import * as fs from 'fs';
import * as os from 'os';
import * as path from 'path';
import { runTests } from '@vscode/test-electron';

async function main(): Promise<void> {
	const extensionDevelopmentPath = path.resolve(__dirname, '../..');
	const extensionTestsPath = path.resolve(__dirname, 'suite', 'index');
	// VS Code creates a Unix socket inside its user data directory, and macOS
	// limits socket paths to ~104 bytes, so keep that directory short instead of
	// using the default under the (possibly deeply nested) extension folder.
	const userDataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'pinpoint-vscode-'));
	try {
		await runTests({
			extensionDevelopmentPath,
			extensionTestsPath,
			launchArgs: [`--user-data-dir=${userDataDir}`],
		});
	} finally {
		fs.rmSync(userDataDir, { recursive: true, force: true });
	}
}

main().catch(error => {
	console.error('Failed to run tests:', error);
	process.exit(1);
});
