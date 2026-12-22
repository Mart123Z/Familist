import { render } from 'preact';
import './styles.css';
import { App } from './App.jsx';
import { startStore } from './lib/store.js';
import { startDrive } from './lib/drive.js';
import './lib/install.js';
import './lib/back.js';
import './lib/update.js';
import { watchTyping } from './lib/typing.js';

watchTyping();

startStore();
startDrive();
render(<App />, document.getElementById('app'));
