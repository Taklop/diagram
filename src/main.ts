import { mount } from 'svelte';
import App from './ui/App.svelte';
import '@fontsource/roboto/400.css';
import '@fontsource/roboto/500.css';
import '@fontsource/roboto/700.css';
import '@fontsource/roboto-mono/400.css';
import '@fontsource/roboto-mono/700.css';
import './app.css';

mount(App, { target: document.getElementById('app')! });
