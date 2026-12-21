---
"@humanikio/sdk": minor
---

`createHumaChatHandler` takes longer messages and more of them by default: `limits.maxChars` is now 100,000 characters (was 4,000), `limits.perMinute` 30 (was 6) and `limits.perDay` 1,000 (was 100). HumaChat itself has no character limit below its 1 MB request size. Set `limits` to keep the old values.
