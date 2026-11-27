# Scape — Station 1.2.1 entry points. `make help` lists them.
SHELL := /bin/bash
.SHELLFLAGS := -eu -o pipefail -c
.DEFAULT_GOAL := help

NAME    := scape
VERSION := $(shell node -p "require('./station.json').version")
NODE_TS := node --experimental-strip-types --no-warnings
RUN     := .run
PORT    ?= 8080
SITE_PORT ?= 4173

.PHONY: help setup dev build test validate up down seed site site-check site-serve dist e2e shots \
        check-lockfile check-design check-site check-version check-logins typecheck lint apple ios mac ios-test ios-shots

help: ## List targets
	@grep -hE '^[a-z-]+:.*## ' $(MAKEFILE_LIST) | awk -F':.*## ' '{printf "  %-14s %s\n", $$1, $$2}'

setup: ## Install dependencies from the lockfile
	pnpm install --frozen-lockfile

dev: ## Server on :8080 and web app on :5173, with reload
	pnpm dev

build: ## Build the web app, then the server bundle
	pnpm build

test: ## Unit, contract and CLI tests
	pnpm -r test

# ------------------------------------------------------------------ validate (Station order)
validate: check-lockfile check-design check-site check-version check-logins typecheck lint test ## Every check, in Station order
	@echo "validate: OK"

check-lockfile:
	node tools/lockfile/check.js

check-design:
	node tools/design/build.mjs --check
	node tools/design/swift.mjs --check

check-site:
	$(NODE_TS) tools/openapi/build.mjs --check
	node tools/site/build.mjs --check

check-version:
	node tools/version/check.js

check-logins:
	node tools/logins/check.js

typecheck:
	pnpm -r typecheck

lint:
	node tools/lint/check.js

# ------------------------------------------------------------------ run
up: ## Run the built server (and web app) on :8080 in the background
	@test -f apps/server/dist/index.js || { echo "Not built: run \`make build\` first."; exit 1; }
	@mkdir -p $(RUN)
	@if [ -f $(RUN)/server.pid ] && kill -0 $$(cat $(RUN)/server.pid) 2>/dev/null; then echo "Already running (pid $$(cat $(RUN)/server.pid))."; exit 0; fi
	@cd apps/server && SCAPE_PORT=$(PORT) SCAPE_DATA_DIR=$${SCAPE_DATA_DIR:-./data} nohup node dist/index.js > ../../$(RUN)/server.log 2>&1 & echo $$! > $(RUN)/server.pid
	@for i in $$(seq 1 40); do curl -sf http://localhost:$(PORT)/api/health >/dev/null && break; sleep 0.25; done
	@curl -sf http://localhost:$(PORT)/api/health >/dev/null && echo "Scape is up on http://localhost:$(PORT) (log: $(RUN)/server.log)" || { echo "Server did not start; see $(RUN)/server.log"; exit 1; }

down: ## Stop the server started by `make up`
	@if [ -f $(RUN)/server.pid ]; then kill $$(cat $(RUN)/server.pid) 2>/dev/null || true; rm -f $(RUN)/server.pid; echo "Stopped."; else echo "Not running."; fi

seed: ## Create the development accounts and demo project (docs/guides/dev-logins.md)
	pnpm --filter @aidenlive/scape-server seed

# ------------------------------------------------------------------ site
site: ## Regenerate OpenAPI, design tokens, public/ and index.html
	$(NODE_TS) tools/openapi/build.mjs
	node tools/design/build.mjs
	node tools/design/swift.mjs
	node tools/site/build.mjs

site-serve: ## Serve index.html and public/ on :4173
	node tools/site/serve.mjs $(SITE_PORT)

# ------------------------------------------------------------------ browser checks
e2e: ## Browser checks against the built stack
	node tests/e2e/run.mjs

shots: ## Browser checks, then retake docs/screenshot.png and docs/screenshots/
	node tests/e2e/run.mjs --shots
	node tools/site/build.mjs

# ------------------------------------------------------------------ release
dist: ## dist/scape-<version>.zip and .sha256 from tracked files
	@mkdir -p dist
	@rm -f dist/$(NAME)-$(VERSION).zip dist/$(NAME)-$(VERSION).zip.sha256
	git archive --format=zip --prefix=$(NAME)-$(VERSION)/ -o dist/$(NAME)-$(VERSION).zip HEAD
	cd dist && sha256sum $(NAME)-$(VERSION).zip > $(NAME)-$(VERSION).zip.sha256
	@cat dist/$(NAME)-$(VERSION).zip.sha256

# ------------------------------------------------------------------ iOS, iPadOS and macOS (needs Xcode 27)
IOS_DEST ?= platform=iOS Simulator,name=iPhone 17 Pro

apple: ios mac ## Build the native app for the iOS Simulator and for macOS

ios: ## Build the native app for the iOS Simulator
	xcodebuild build -project apps/apple/Scape.xcodeproj -scheme Scape -destination 'generic/platform=iOS Simulator' -quiet

mac: ## Build the native app for macOS
	xcodebuild build -project apps/apple/Scape.xcodeproj -scheme Scape -destination 'generic/platform=macOS' -quiet

ios-test: ## ScapeKit unit tests, then the UI journey (needs `make up` with seeded accounts)
	swift test --package-path apps/apple/ScapeKit
	TEST_RUNNER_SCAPE_TEST_SERVER=$${SCAPE_TEST_SERVER:-http://localhost:8080} xcodebuild test -project apps/apple/Scape.xcodeproj -scheme Scape -destination '$(IOS_DEST)'

ios-shots: ## Screenshots on several iPhone and iPad simulators into docs/screenshots/ios/
	apps/apple/scripts/screenshots.sh
