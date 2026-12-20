import { render } from 'preact';
import './styles.css';
import { App } from './App.jsx';
import { startStore } from './lib/store.js';
import './lib/install.js';

startStore();
render(<App />, document.getElementById('app'));
