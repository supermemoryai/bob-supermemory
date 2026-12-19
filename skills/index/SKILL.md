---
name: index
description: >-
  Index this codebase into Supermemory: architecture, conventions, and how to
  run. Use when the user asks to index the repo or save project structure to
  memory.
user-invocable: true
---

Explore this codebase deeply and compile findings into Supermemory.

## Phase 0: Detect Ecosystem

Check which manifest files exist at the repo root (and one level deep): `package.json`, `Cargo.toml`, `pyproject.toml`, `go.mod`, `pom.xml`, `Gemfile`, `composer.json`, `Package.swift`, `mix.exs`, `*.sln`, `*.csproj`.

## Phase 1: Project Overview

Read manifests, `README.md`, CI config, and Docker files. Note project name, purpose, tech stack, and how to run, build, and test.

## Phase 2: Architecture

Map folders, entry points, API routes, data models, and data flow.

## Phase 3: Conventions

Note naming, file layout, and recent git history (`git log --oneline -20`).

## Phase 4: Key Files

Read auth, database, API clients, and shared utilities.

## Save

Save several focused memories with the supermemory `add_memory` MCP tool (`mcp__…supermemory__add_memory`). Omit `containerTag` so the write stays in this repo's space. Do not dump one giant memory.

Skip `node_modules`, build output, generated files, and lock files.

Confirm with: `Codebase indexed — [N] memories saved about [project name]`
