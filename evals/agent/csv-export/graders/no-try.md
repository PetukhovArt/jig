---
type: regex
target:
  source: files
  exclude: ['**/*.md', '**/*.test.ts']
match: not_contains
pattern: '^\+(?!\+\+).*\b(try\s*\{|as any\b|:\s*any\b)'
flags: m
arm: both
---
