#!/bin/sh
# Puts the latest app online (GitHub Pages) after a commit.
# The external drive leaves "._" files behind that confuse git, so clear them first.
set -e
cd "$(dirname "$0")/.."
find .git -name '._*' -delete
git push origin main
git push origin "$(git subtree split --prefix app main)":refs/heads/gh-pages --force
find .git -name '._*' -delete
echo "Published. Live in about a minute at https://abhishekshah1124.github.io/our-money/"
