const assert = require('node:assert/strict');
const { execFileSync } = require('node:child_process');
const { createHash } = require('node:crypto');
const { readFileSync } = require('node:fs');
const { name, publisher, version } = require('../package.json');

function run(command, ...args) {
	return execFileSync(command, args, { encoding: 'utf8' }).trim();
}

function npm(...args) {
	execFileSync(process.execPath, [process.env.npm_execpath, ...args], { stdio: 'inherit' });
}

assert.equal(process.argv[2], version, `Pass the intended release version (manifest: ${version})`);
assert.equal(run('git', 'status', '--porcelain'), '', 'Run the release check in a clean checkout');
const commit = run('git', 'rev-parse', 'HEAD');
console.log(`Checking ${name} ${version} at ${commit}`);
console.log(`Node ${process.version}, npm ${run(process.execPath, process.env.npm_execpath, '--version')}`);

npm('ci');
npm('test');
npm('run', 'package');

const archive = `${name}-${version}.vsix`;
run('unzip', '-tq', archive);
const files = run('unzip', '-Z1', archive).split(/\r?\n/);
assert.deepEqual(files.sort(), [
	'[Content_Types].xml',
	'extension.vsixmanifest',
	'extension/LICENSE.txt',
	'extension/changelog.md',
	'extension/images/icon.png',
	'extension/out/extension.js',
	'extension/out/link.js',
	'extension/out/remote.js',
	'extension/out/resolve.js',
	'extension/out/selection.js',
	'extension/package.json',
	'extension/readme.md',
], 'Unexpected or missing VSIX files');

const packaged = JSON.parse(run('unzip', '-p', archive, 'extension/package.json'));
assert.equal(packaged.name, name);
assert.equal(packaged.publisher, publisher);
assert.equal(packaged.version, version);
assert.equal(packaged.main, './out/extension.js');

assert.equal(run('git', 'rev-parse', 'HEAD'), commit, 'Source commit changed during the release check');
assert.equal(run('git', 'status', '--porcelain'), '', 'Checkout changed during the release check');
console.log(`Verified ${archive} at ${commit}`);
console.log(`SHA-256: ${createHash('sha256').update(readFileSync(archive)).digest('hex')}`);
