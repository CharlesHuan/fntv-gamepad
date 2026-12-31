const { build, Platform, Arch } = require('electron-builder');
const { version } = require('../package.json');

build({
    targets: Platform.WINDOWS.createTarget('zip', Arch.x64),
    config: {
        directories: { output: `release/portable/${version}` },
        artifactName: 'FNMedia-Gamepad_${version}_portable_${arch}.${ext}',
        win: {
            extraFiles: [
                { from: 'resource/portable', to: '.', filter: ['**/*'] },
                { from: 'TV-INTERACTION.md', to: '手柄交互说明.md' },
            ],
        },
    },
}).catch(error => {
    console.error(error.message);
    process.exitCode = 1;
});
