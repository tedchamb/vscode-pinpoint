import assert from 'node:assert/strict';
import Module from 'node:module';
import { beforeEach, describe, it, mock } from 'node:test';

const rootUri = { fsPath: '/repo' };
const commands = new Map<string, () => Promise<void>>();
const effects: string[] = [];
const prompts: string[][] = [];
const answers: (string | undefined)[] = [];
const errors: string[] = [];
const head = 'a'.repeat(40);
const base = 'b'.repeat(40);
const link = (sha: string) => `https://github.com/acme/widgets/blob/${sha}/file.ts#L1`;
let pushed: boolean;
let hasBase: boolean;
let committed: string;
let push: () => void;
let gitInstalled: boolean;

const repository = {
	rootUri,
	state: { remotes: [{ name: 'origin', fetchUrl: 'https://github.com/acme/widgets.git' }] },
	getCommit: async () => ({ hash: head }),
	getBranches: async () => pushed ? [{ remote: 'origin' }] : [],
	getBranch: async () => ({ commit: hasBase ? base : undefined }),
	getMergeBase: async () => base,
	show: async () => committed,
};
const git = {
	enabled: true,
	getAPI: () => ({ state: 'initialized', getRepository: () => repository }),
};
const cursor = { line: 0, character: 0 };
const vscode = {
	commands: {
		registerCommand: (id: string, run: () => Promise<void>) => commands.set(id, run),
		executeCommand: async (id: string, uri: typeof rootUri) => {
			assert.equal(id, 'git.push');
			assert.equal(uri, rootUri);
			effects.push('push');
			push();
		},
	},
	extensions: { getExtension: () => gitInstalled ? { isActive: true, exports: git } : undefined },
	workspace: { getConfiguration: () => ({ get: (_key: string, fallback: unknown) => fallback }) },
	window: {
		activeTextEditor: {
			document: { uri: { fsPath: '/repo/file.ts' }, lineAt: () => ({ text: 'selected' }) },
			selection: { start: cursor, end: cursor },
		},
		showWarningMessage: async (_message: string, options: { modal: boolean }, ...choices: string[]) => {
			assert.equal(options.modal, true);
			prompts.push(choices);
			const answer = answers.shift();
			if (answer !== undefined) {
				assert.ok(choices.includes(answer));
			}
			return answer;
		},
		showErrorMessage: (message: string) => errors.push(message),
		setStatusBarMessage: () => {},
	},
	Uri: { parse: (url: string) => url },
	env: {
		clipboard: { writeText: async (url: string) => effects.push(`copy ${url}`) },
		openExternal: async (url: string) => effects.push(`open ${url}`),
	},
};

// The extension host supplies `vscode`. Substitute it only while loading the
// CommonJS entry point in this isolated Node test process.
const originalRequire = Module.prototype.require;
const loader = mock.method(Module.prototype, 'require', function (this: NodeModule, id: string) {
	return id === 'vscode' ? vscode : originalRequire.call(this, id);
});
try {
	require('../../extension').activate({ subscriptions: [] });
} finally {
	loader.mock.restore();
}

beforeEach(() => {
	effects.length = prompts.length = answers.length = errors.length = 0;
	git.enabled = true;
	gitInstalled = true;
	pushed = false;
	hasBase = true;
	committed = 'different';
	push = () => { pushed = true; };
});

async function run(action: string, ...choices: (string | undefined)[]): Promise<void> {
	answers.push(...choices);
	const command = commands.get(`pinpoint.${action}Link`);
	assert.ok(command);
	await command();
	assert.deepEqual(answers, []);
}

for (const action of ['copy', 'open']) {
	const anyway = action === 'copy' ? 'Copy Anyway' : 'Open Anyway';
	describe(action, () => {
		it('cancels without pushing or delivering in every initial warning state', async () => {
			await run(action, undefined);
			pushed = true;
			await run(action, undefined);
			pushed = hasBase = false;
			await run(action, undefined);
			assert.deepEqual(prompts, [['Push and Retry', anyway], [anyway], ['Push and Retry']]);
			assert.deepEqual(effects, []);
			assert.deepEqual(errors, []);
		});

		it('delivers only the chosen older link without pushing', async () => {
			await run(action, anyway);
			assert.deepEqual(effects, [`${action} ${link(base)}`]);
			assert.deepEqual(errors, []);
		});

		it('pushes once and delivers the newly matching HEAD', async () => {
			hasBase = false;
			committed = 'selected';
			await run(action, 'Push and Retry');
			assert.deepEqual(effects, ['push', `${action} ${link(head)}`]);
			assert.deepEqual(errors, []);
		});

		it('does not deliver a still-different link after dismissing the retry warning', async () => {
			await run(action, 'Push and Retry', undefined);
			assert.deepEqual(prompts, [['Push and Retry', anyway], [anyway]]);
			assert.deepEqual(effects, ['push']);
			assert.deepEqual(errors, []);
		});

		it('delivers the retry result only with fresh consent', async () => {
			await run(action, 'Push and Retry', anyway);
			assert.deepEqual(effects, ['push', `${action} ${link(head)}`]);
			assert.deepEqual(errors, []);
		});
	});
}

it('skips selection and blob reads when no pushed commit exists', async t => {
	hasBase = false;
	const { document, selection } = vscode.window.activeTextEditor;
	const lines = t.mock.method(document, 'lineAt');
	const blobs = t.mock.method(repository, 'show');
	selection.end = { line: 99_999, character: 1 };
	try {
		await run('copy', undefined);
		assert.deepEqual(prompts, [['Push and Retry']]);
		assert.equal(lines.mock.callCount(), 0);
		assert.equal(blobs.mock.callCount(), 0);
		assert.deepEqual(errors, []);
	} finally {
		selection.end = cursor;
	}
});

it('reports an unsuccessful push without delivery', async () => {
	hasBase = false;
	push = () => {};
	await run('copy', 'Push and Retry');
	assert.deepEqual(effects, ['push']);
	assert.match(errors.join(), /push does not seem to have reached GitHub/);
});

it('reports a rejected push without retrying or delivering', async () => {
	push = () => { throw new Error('push failed'); };
	await run('open', 'Push and Retry');
	assert.deepEqual(effects, ['push']);
	assert.deepEqual(errors, ['Pinpoint: push failed']);
});

it('reports disabled Git without prompting or delivering', async () => {
	git.enabled = false;
	await run('copy');
	assert.match(errors.join(), /Git extension is disabled/);
	assert.deepEqual(prompts, []);
	assert.deepEqual(effects, []);
});

it('limits an explicit remote to one matching tracking ref and checks again after pushing', async t => {
	t.mock.method(vscode.workspace, 'getConfiguration', () => ({
		get: (key: string, fallback: unknown) => key === 'remote' ? 'origin' : fallback,
	}));
	const queries = t.mock.method(repository, 'getBranches');
	hasBase = false;
	committed = 'selected';
	await run('copy', 'Push and Retry');
	const query = { remote: true, contains: head, pattern: 'refs/remotes/origin/', count: 1 };
	assert.deepEqual(queries.mock.calls.map(call => call.arguments), [[query], [query]]);
	assert.deepEqual(effects, ['push', `copy ${link(head)}`]);
	assert.deepEqual(errors, []);
});

it('keeps automatic remote selection unrestricted', async t => {
	const queries = t.mock.method(repository, 'getBranches');
	await run('copy', undefined);
	assert.deepEqual(queries.mock.calls[0].arguments, [{ remote: true, contains: head }]);
});

it('reports missing Git without prompting or delivering', async () => {
	gitInstalled = false;
	await run('open');
	assert.match(errors.join(), /Git extension is not available/);
	assert.deepEqual(prompts, []);
	assert.deepEqual(effects, []);
});
