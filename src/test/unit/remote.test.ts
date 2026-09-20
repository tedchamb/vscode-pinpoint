import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { isGitHubHost, normalizeHost, parseGitHubRemote, parseRemoteUrl } from '../../remote';

describe('parseGitHubRemote', () => {
	const expected = { host: 'github.com', owner: 'acme', repo: 'widgets' };
	const urls = [
		'https://github.com/acme/widgets.git',
		'https://github.com/acme/widgets',
		'https://github.com/acme/widgets/',
		'https://user@github.com/acme/widgets.git',
		'https://user:token@github.com/acme/widgets.git',
		'git@github.com:acme/widgets.git',
		'git@github.com:acme/widgets',
		'github.com:acme/widgets.git',
		'ssh://git@github.com/acme/widgets.git',
		'ssh://git@github.com:22/acme/widgets.git',
		'ssh://git@ssh.github.com:443/acme/widgets.git',
		'git://github.com/acme/widgets.git',
		'git@github.com-work:acme/widgets.git',
		'git@GitHub.com:acme/widgets.git',
		'  https://github.com/acme/widgets.git\n',
	];
	for (const url of urls) {
		it(`parses ${JSON.stringify(url)}`, () => {
			assert.deepEqual(parseGitHubRemote(url), expected);
		});
	}

	it('keeps the owner and repository case', () => {
		assert.deepEqual(parseGitHubRemote('git@github.com:Acme/My-Widgets.git'), { host: 'github.com', owner: 'Acme', repo: 'My-Widgets' });
	});

	it('accepts GitHub Enterprise hosts that are configured', () => {
		assert.equal(parseGitHubRemote('git@github.example.com:acme/widgets.git'), undefined);
		assert.deepEqual(parseGitHubRemote('git@github.example.com:acme/widgets.git', ['github.example.com']), {
			host: 'github.example.com',
			owner: 'acme',
			repo: 'widgets',
		});
	});

	it('accepts *.ghe.com and *.github.com without configuration', () => {
		assert.equal(parseGitHubRemote('https://acme.ghe.com/acme/widgets.git')?.host, 'acme.ghe.com');
		assert.equal(parseGitHubRemote('https://acme.github.com/acme/widgets.git')?.host, 'acme.github.com');
	});

	it('rejects hosts that are not GitHub', () => {
		assert.equal(parseGitHubRemote('git@gitlab.com:acme/widgets.git'), undefined);
		assert.equal(parseGitHubRemote('https://bitbucket.org/acme/widgets.git'), undefined);
		assert.equal(parseGitHubRemote('https://mygithub.example.com/acme/widgets.git'), undefined);
	});

	it('rejects paths that are not owner/repo', () => {
		assert.equal(parseGitHubRemote('https://github.com/acme'), undefined);
		assert.equal(parseGitHubRemote('https://github.com/acme/widgets/extra.git'), undefined);
	});

	it('rejects local paths', () => {
		assert.equal(parseGitHubRemote('/Users/me/widgets'), undefined);
		assert.equal(parseGitHubRemote('../widgets'), undefined);
		assert.equal(parseGitHubRemote('C:\\repos\\widgets'), undefined);
		assert.equal(parseGitHubRemote('file:///Users/me/widgets'), undefined);
	});
});

describe('parseRemoteUrl', () => {
	it('lower-cases the host and strips the user and port', () => {
		assert.deepEqual(parseRemoteUrl('ssh://Git@Example.COM:2222/a/b.git'), { host: 'example.com', path: 'a/b.git' });
	});
	it('returns undefined for plain paths', () => {
		assert.equal(parseRemoteUrl('/tmp/repo'), undefined);
	});
});

describe('normalizeHost', () => {
	it('maps SSH aliases onto github.com', () => {
		assert.equal(normalizeHost('ssh.github.com'), 'github.com');
		assert.equal(normalizeHost('github.com-personal'), 'github.com');
		assert.equal(normalizeHost('github.com.work'), 'github.com');
	});
	it('leaves other hosts alone', () => {
		assert.equal(normalizeHost('github.example.com'), 'github.example.com');
	});
});

describe('isGitHubHost', () => {
	it('matches configured hosts case-insensitively', () => {
		assert.equal(isGitHubHost('GitHub.Example.com', [' github.example.com ']), true);
		assert.equal(isGitHubHost('github.example.com', []), false);
	});
});
