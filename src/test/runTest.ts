import { spawnSync } from 'child_process';
import * as fs from 'fs';
import * as os from 'os';
import * as path from 'path';
import { downloadAndUnzipVSCode, runTests } from '@vscode/test-electron';

async function main(): Promise<void> {
	const extensionDevelopmentPath = path.resolve(__dirname, '../..');
	const extensionTestsPath = path.resolve(__dirname, 'suite', 'index');
	// VS Code creates a Unix socket inside its user data directory, and macOS
	// limits socket paths to ~104 bytes, so keep that directory short instead of
	// using the default under the (possibly deeply nested) extension folder.
	const userDataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'pinpoint-vscode-'));
	// The suite opens its own repositories explicitly, without automatic discovery. Turning off
	// the AI features also stops VS Code from starting its agent host, which can keep it from exiting.
	fs.mkdirSync(path.join(userDataDir, 'User'));
	fs.writeFileSync(path.join(userDataDir, 'User', 'settings.json'), JSON.stringify({
		'git.autoRepositoryDetection': false,
		'git.autofetch': false,
		'chat.disableAIFeatures': true,
	}));
	try {
		const launchArgs = [`--user-data-dir=${userDataDir}`];
		if (process.platform !== 'darwin') {
			await runTests({ extensionDevelopmentPath, extensionTestsPath, launchArgs });
			return;
		}

		const executable = await downloadAndUnzipVSCode({ extensionDevelopmentPath });
		// The extension host can finish while Electron hangs during macOS shutdown.
		// Bound the lifetime of this test process, not the download or other instances.
		const result = spawnSync(executable, [
			`--extensionDevelopmentPath=${extensionDevelopmentPath}`,
			`--extensionTestsPath=${extensionTestsPath}`,
			...launchArgs,
			`--extensions-dir=${path.join(userDataDir, 'extensions')}`,
			'--disable-gpu', '--disable-crash-reporter', '--disable-telemetry',
			'--disable-updates', '--skip-welcome', '--skip-release-notes',
			'--disable-workspace-trust',
		], {
			env: { ...process.env, GIT_CONFIG_GLOBAL: os.devNull, GIT_CONFIG_NOSYSTEM: '1' },
			stdio: 'inherit',
			timeout: 180_000,
			killSignal: 'SIGKILL',
		});
		if (result.error) {
			if ('code' in result.error && result.error.code === 'ETIMEDOUT') {
				throw new Error('VS Code did not exit within 3 minutes. Check the integration test and shutdown logs above.');
			}
			throw result.error;
		}
		if (result.status !== 0) {
			throw new Error(`VS Code integration tests exited with ${result.signal ?? result.status}.`);
		}
	} finally {
		// On Windows, VS Code can keep files open for a moment after it exits.
		fs.rmSync(userDataDir, { recursive: true, force: true, maxRetries: 5, retryDelay: 500 });
	}
}

main().catch(error => {
	console.error('Failed to run tests:', error);
	process.exit(1);
});
