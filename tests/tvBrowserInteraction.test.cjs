const test = require('node:test');
const assert = require('node:assert/strict');
const path = require('node:path');
const { spawn } = require('node:child_process');

test('compiled preload retains TV navigation and delegates skip editing to original controls offscreen', { timeout:180000 }, async t => {
    const executable = require('electron');
    const env = { ...process.env };
    delete env.ELECTRON_RUN_AS_NODE;
    const child = spawn(executable,[path.join(__dirname,'fixtures/tv-browser-harness.cjs')],{
        env, windowsHide:true, stdio:['ignore','pipe','pipe'],
    });
    let output='';
    child.stdout.on('data',data=>{output+=data;});
    child.stderr.on('data',data=>{output+=data;});
    const timer=setTimeout(()=>child.kill(),175000);
    const code=await new Promise((resolve,reject)=>{child.once('exit',resolve);child.once('error',reject);});
    clearTimeout(timer);
    assert.equal(code,0,output);
    const result=/FNTV_TV_RESULT (.*)/.exec(output);
    assert.ok(result,output);
    const report = JSON.parse(result[1]);
    assert.equal(report.hidden, true);
    assert.equal(report.legacyPlaybackDialogs, 0);
    const scenario = env.FNTV_TV_SHORTCUT_ONLY === '1' ? 'the playback shortcuts '
        : env.FNTV_TV_STRESS_ONLY === '1' ? 'the rapid player '
        : env.FNTV_TV_SETTINGS_ONLY === '1' ? 'the TV settings '
        : env.FNTV_TV_SPEED_ONLY === '1' ? 'the real speed ' : 'skip time editing ';
    assert.ok(report.passed.some(name => name.startsWith(scenario)), 'The selected original controls run through the compiled preload');
    for (const name of report.passed) await t.test(name,()=>{});
});
