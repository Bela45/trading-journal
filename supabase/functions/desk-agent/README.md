# desk-agent (Marcus Hale, Notes tab)

Answers a question from the Notes tab. Body: `{text, images[], video, history[], date, tz}`.
Images are JPEG/PNG/WebP data URLs (max 8). Video is only a file name; the browser sends still frames as images.
Uses the live COT, pair levels and gold bias plus the user's last trades. Needs the `ANTHROPIC_API_KEY` secret.
Limit: 30 questions per hour per user. Model: `DESK_AGENT_MODEL` (default claude-sonnet-5-5).

## Where notes are stored
The Notes tab saves every note, question and answer in the `desk_notes` table (row level security: each user sees only their own rows).
Columns: user_id, id, day, role (me/ai), body, images (small thumbnails), video, frames, created_at.
A copy is also kept on the device and uploaded later if the phone is offline.
