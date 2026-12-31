import { app } from 'electron';
import * as fs from 'node:fs';
import * as path from 'node:path';
import { USER_DATA_PATH } from '../../public/constants';

// This module runs before logging, configuration and session modules are loaded.
fs.mkdirSync(USER_DATA_PATH, { recursive: true });
app.setPath('userData', USER_DATA_PATH);
app.setPath('sessionData', USER_DATA_PATH);
app.setAppLogsPath(path.join(USER_DATA_PATH, 'logs'));
