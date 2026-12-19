#!/usr/bin/env node
const { resolvePluginRoot } = require('./lib/plugin-root');

process.stdout.write(`${resolvePluginRoot(process.cwd())}\n`);
