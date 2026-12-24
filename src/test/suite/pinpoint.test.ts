/**
 * End-to-end tests that run inside a real VS Code instance against a
 * throw-away Git repository. "Pushed" state is simulated by creating
 * remote-tracking refs by hand, so no network access is needed.
 */
import * as assert from 'assert';
import { execFileSync } from 'child_process';
import * as fs from 'fs';
import * as os from 'os';
import * as path from 'path';
import * as vscode from 'vscode';
import type { PinpointApi } from '../../extension';
import type { API as GitAPI, GitExtension, Repository } from '../../git';

const EXTENSION_ID = 'tedchamb.pinpoint';
const REMOTE_URL = 'git@github.com:acme/widgets.git';
const FILE_LINES = ['line one', 'line two', 'line three', 'line four', 'line five'];

function git(cwd: string, ...args: string[]): string {
	return execFileSync('git', args, {
		cwd,
		encoding: 'utf8',
		env: {
			...process.env,
			// Git accepts this on Windows too, but not os.devNull's name for it there.
			GIT_CONFIG_GLOBAL: '/dev/null',
			GIT_CONFIG_NOSYSTEM: '1',
			GIT_AUTHOR_NAME: 'Pinpoint Tests',
			GIT_AUTHOR_EMAIL: 'pinpoint@example.com',
			GIT_COMMITTER_NAME: 'Pinpoint Tests',
			GIT_COMMITTER_EMAIL: 'pinpoint@example.com',
		},
	}).trim();
}

async function until(condition: () => boolean, description: string, timeoutMs = 15_000): Promise<void> {
	const deadline = Date.now() + timeoutMs;
	while (!condition()) {
		if (Date.now() > deadline) {
			throw new Error(`Timed out waiting for ${description}`);
		}
		await new Promise(resolve => setTimeout(resolve, 100));
	}
}

function createRepository(): { root: string; file: string } {
	// The native version also expands short Windows names such as RUNNER~1, as Git does.
	const root = fs.realpathSync.native(fs.mkdtempSync(path.join(os.tmpdir(), 'pinpoint-test-')));
	fs.mkdirSync(path.join(root, 'src'));
	const file = path.join(root, 'src', 'app.ts');
	fs.writeFileSync(file, FILE_LINES.join('\n') + '\n');
	git(root, 'init', '-q', '-b', 'main');
	git(root, 'add', '.');
	git(root, 'commit', '-q', '-m', 'initial');
	git(root, 'remote', 'add', 'origin', REMOTE_URL);
	return { root, file };
}

describe('Pinpoint', function () {
	let root: string;
	let file: string;
	let pushedSha: string;
	let gitApi: GitAPI;
	let repository: Repository;
	let api: PinpointApi;
	const config = vscode.workspace.getConfiguration('pinpoint');

	before(async () => {
		({ root, file } = createRepository());
		pushedSha = git(root, 'rev-parse', 'HEAD');
		git(root, 'update-ref', 'refs/remotes/origin/main', pushedSha);
		git(root, 'branch', '--set-upstream-to=origin/main', 'main');

		const gitExtension = vscode.extensions.getExtension<GitExtension>('vscode.git');
		assert.ok(gitExtension, 'the built-in Git extension should be available');
		gitApi = (await gitExtension.activate()).getAPI(1);
		await until(() => gitApi.state === 'initialized', 'the Git extension to initialize');
		const opened = await gitApi.openRepository(vscode.Uri.file(root));
		assert.ok(opened, 'the Git extension should open the temporary repository');
		repository = opened;
		await until(() => !!repository.state.HEAD?.upstream, 'the repository state to load');

		const extension = vscode.extensions.getExtension<PinpointApi>(EXTENSION_ID);
		assert.ok(extension, `${EXTENSION_ID} should be installed`);
		api = await extension.activate();
	});

	async function removeRepository(directory: string): Promise<void> {
		await vscode.commands.executeCommand('workbench.action.closeAllEditors');
		// Stop Git's watchers before deleting their working directory.
		const uri = vscode.Uri.file(directory);
		const opened = gitApi?.getRepository(uri);
		// Compare with path.relative, because Windows drive letters can differ in case.
		if (opened && path.relative(opened.rootUri.fsPath, directory) === '') {
			await vscode.commands.executeCommand('git.close', uri);
			await until(() => !gitApi.getRepository(uri), 'Git to close the test repository');
		}
		try {
			fs.rmSync(directory, { recursive: true, force: true });
		} catch (error) {
			// Windows can't delete a folder that VS Code still holds open. Leaving a temporary
			// folder behind isn't a test failure there.
			if (process.platform !== 'win32') {
				throw error;
			}
			console.warn(`Could not remove ${directory}: ${error}`);
		}
	}

	after(async () => {
		await config.update('includeColumns', undefined, vscode.ConfigurationTarget.Global);
		await config.update('remote', undefined, vscode.ConfigurationTarget.Global);
		if (root) {
			await removeRepository(root);
		}
	});

	async function openAndSelect(selection: vscode.Selection, filePath = file): Promise<vscode.TextEditor> {
		const document = await vscode.workspace.openTextDocument(filePath);
		const editor = await vscode.window.showTextDocument(document);
		editor.selection = selection;
		return editor;
	}

	const url = (sha: string, anchor: string) => `https://github.com/acme/widgets/blob/${sha}/src/app.ts#${anchor}`;

	it('copies a permalink to the selected lines', async () => {
		await openAndSelect(new vscode.Selection(2, 0, 3, 4));
		const savedClipboard = await vscode.env.clipboard.readText();
		try {
			await vscode.commands.executeCommand('pinpoint.copyLink');
			assert.strictEqual(await vscode.env.clipboard.readText(), url(pushedSha, 'L3-L4'));
		} finally {
			await vscode.env.clipboard.writeText(savedClipboard);
		}
	});

	it('links to the cursor line for an empty selection', async () => {
		const editor = await openAndSelect(new vscode.Selection(1, 3, 1, 3));
		const result = await api.resolve(editor.document, editor.selection);
		assert.strictEqual(result.kind, 'exact');
		assert.strictEqual(result.url, url(pushedSha, 'L2'));
	});

	it('leaves out the trailing line when the selection ends at column 0', async () => {
		const editor = await openAndSelect(new vscode.Selection(0, 0, 2, 0));
		const result = await api.resolve(editor.document, editor.selection);
		assert.strictEqual(result.kind, 'exact');
		assert.strictEqual(result.url, url(pushedSha, 'L1-L2'));
	});

	it('includes columns when pinpoint.includeColumns is on', async () => {
		await config.update('includeColumns', true, vscode.ConfigurationTarget.Global);
		try {
			const editor = await openAndSelect(new vscode.Selection(2, 2, 3, 4));
			const result = await api.resolve(editor.document, editor.selection);
			assert.strictEqual(result.kind, 'exact');
			assert.strictEqual(result.url, url(pushedSha, 'L3C3-L4C5'));
		} finally {
			await config.update('includeColumns', undefined, vscode.ConfigurationTarget.Global);
		}
	});

	it('flags uncommitted edits inside the selected lines', async () => {
		const editor = await openAndSelect(new vscode.Selection(2, 0, 2, 0));
		try {
			await editor.edit(edit => edit.insert(new vscode.Position(2, 0), 'changed '));
			const result = await api.resolve(editor.document, editor.selection);
			assert.strictEqual(result.kind, 'stale');
			assert.strictEqual(result.headPushed, true);
			assert.strictEqual(result.url, url(pushedSha, 'L3'));
		} finally {
			await vscode.commands.executeCommand('workbench.action.files.revert');
		}
	});

	it('ignores uncommitted edits outside the selected lines', async () => {
		const editor = await openAndSelect(new vscode.Selection(1, 0, 1, 0));
		try {
			await editor.edit(edit => edit.insert(new vscode.Position(4, 0), 'changed '));
			const result = await api.resolve(editor.document, editor.selection);
			assert.strictEqual(result.kind, 'exact');
			assert.strictEqual(result.url, url(pushedSha, 'L2'));
		} finally {
			await vscode.commands.executeCommand('workbench.action.files.revert');
		}
	});

	it('rejects a configured remote that does not point at GitHub', async () => {
		git(root, 'remote', 'add', 'lab', 'git@gitlab.com:acme/widgets.git');
		await repository.status();
		await until(() => repository.state.remotes.some(r => r.name === 'lab'), 'the new remote to show up');
		await config.update('remote', 'lab', vscode.ConfigurationTarget.Global);
		try {
			const editor = await openAndSelect(new vscode.Selection(0, 0, 0, 0));
			await assert.rejects(api.resolve(editor.document, editor.selection), /does not point at GitHub/);
		} finally {
			await config.update('remote', undefined, vscode.ConfigurationTarget.Global);
			git(root, 'remote', 'remove', 'lab');
			await repository.status();
		}
	});

	it('checks only the configured remote and notices updated tracking refs', async () => {
		const editor = await openAndSelect(new vscode.Selection(0, 0, 0, 0));
		git(root, 'remote', 'add', 'orig', 'https://github.com/acme/fork.git');
		try {
			await repository.status();
			await until(() => repository.state.remotes.some(r => r.name === 'orig'), 'the fork to show up');
			await config.update('remote', 'orig', vscode.ConfigurationTarget.Global);
			const before = await api.resolve(editor.document, editor.selection);
			assert.strictEqual(before.kind, 'unpushed');
			assert.strictEqual(before.remote, 'orig');

			git(root, 'update-ref', 'refs/remotes/orig/topic', pushedSha);
			const after = await api.resolve(editor.document, editor.selection);
			assert.strictEqual(after.kind, 'exact');
			assert.strictEqual(after.url, `https://github.com/acme/fork/blob/${pushedSha}/src/app.ts#L1`);
		} finally {
			await config.update('remote', undefined, vscode.ConfigurationTarget.Global);
			git(root, 'remote', 'remove', 'orig');
			await repository.status();
		}
	});

	it('falls back to the last pushed commit when unpushed commits leave the selection alone', async () => {
		fs.writeFileSync(path.join(root, 'other.txt'), 'hello\n');
		git(root, 'add', '.');
		git(root, 'commit', '-q', '-m', 'unrelated change');
		assert.notStrictEqual(git(root, 'rev-parse', 'HEAD'), pushedSha);

		const editor = await openAndSelect(new vscode.Selection(0, 0, 1, 0));
		const result = await api.resolve(editor.document, editor.selection);
		assert.strictEqual(result.kind, 'exact');
		assert.strictEqual(result.sha, pushedSha);
		assert.strictEqual(result.url, url(pushedSha, 'L1'));
	});

	it('flags selected lines that only exist in unpushed commits', async () => {
		await vscode.commands.executeCommand('workbench.action.closeAllEditors');
		const changed = [...FILE_LINES];
		changed[2] = 'line three, revised';
		fs.writeFileSync(file, changed.join('\n') + '\n');
		git(root, 'commit', '-q', '-am', 'revise line three');

		// The document may still be the one opened by the earlier tests and only get
		// reloaded from disk a moment later; that reload also resets the selection,
		// so wait for the new contents before selecting anything.
		const editor = await vscode.window.showTextDocument(await vscode.workspace.openTextDocument(file));
		await until(() => editor.document.lineAt(2).text === changed[2], 'the editor to show the new file contents');
		editor.selection = new vscode.Selection(2, 0, 3, 0);

		const revised = await api.resolve(editor.document, editor.selection);
		assert.strictEqual(revised.kind, 'stale', `expected a stale result, got ${JSON.stringify(revised, ['kind', 'url', 'sha', 'headPushed'])}`);
		assert.strictEqual(revised.headPushed, false);
		assert.strictEqual(revised.url, url(pushedSha, 'L3'));

		editor.selection = new vscode.Selection(0, 0, 0, 0);
		const untouched = await api.resolve(editor.document, editor.selection);
		assert.strictEqual(untouched.kind, 'exact');
		assert.strictEqual(untouched.url, url(pushedSha, 'L1'));
	});

	it('reports that nothing is pushed when the remote has no branches yet', async () => {
		const fresh = createRepository();
		try {
			const opened = await gitApi.openRepository(vscode.Uri.file(fresh.root));
			assert.ok(opened);
			await opened.status();
			await until(() => opened.state.remotes.length > 0, 'the fresh repository state to load');

			const editor = await openAndSelect(new vscode.Selection(0, 0, 0, 0), fresh.file);
			const result = await api.resolve(editor.document, editor.selection);
			assert.strictEqual(result.kind, 'unpushed');
			assert.strictEqual(result.remote, 'origin');
		} finally {
			await removeRepository(fresh.root);
		}
	});
});
