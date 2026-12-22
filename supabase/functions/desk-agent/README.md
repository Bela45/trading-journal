# desk-agent (Marcus Hale, Notes tab)

Answers a question from the Notes tab. Body: `{text, images[], video, history[], date, tz}`.
Images are JPEG/PNG/WebP data URLs (max 8). Video is only a file name; the browser sends still frames as images.
Uses the live COT, pair levels and gold bias plus the user's last trades. Needs the `ANTHROPIC_API_KEY` secret.
Limit: 30 questions per hour per user. Model: `DESK_AGENT_MODEL` (default claude-sonnet-5-5).
