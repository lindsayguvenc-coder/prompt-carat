#!/bin/sh
# Builds dist/prompt-carat-extension.zip from the extension/ folder.
# Unzipping it makes a "prompt-carat" folder you can pick in chrome://extensions → Load unpacked.
set -e
cd "$(dirname "$0")/.."
rm -rf dist/tmp && mkdir -p dist/tmp/prompt-carat
cp -R extension/. dist/tmp/prompt-carat/
rm -f dist/prompt-carat-extension.zip
(cd dist/tmp && zip -qrX ../prompt-carat-extension.zip prompt-carat)
rm -rf dist/tmp
echo "built dist/prompt-carat-extension.zip"
