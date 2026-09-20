# Changelog

## 0.1.0

- Initial release.
- `Pinpoint: Copy GitHub Link to Selection` and `Pinpoint: Open Selection on GitHub` commands, in the editor context menu, the command palette and on keybindings.
- Links are pinned to a commit that exists on GitHub: HEAD when it is pushed, otherwise the last pushed commit if the selected lines are unchanged there.
- Warns, with a `Push and Retry` option, when the selected lines are not on GitHub yet.
- Optional column-precise links (`pinpoint.includeColumns`), remote override (`pinpoint.remote`) and GitHub Enterprise hosts (`pinpoint.githubHosts`).
