---
name: youtube
description: "Search YouTube, browse channels, fetch video metadata and transcripts for research and summarization."
metadata:
  {
    "openclaw":
      {
        "emoji": "📺",
        "requires": { "bins": ["python3"], "pip": ["youtube-transcript-api"] },
        "install":
          [
            {
              "id": "pip",
              "kind": "pip",
              "packages": ["youtube-transcript-api"],
              "label": "Install YouTube transcript API (pip)",
            },
          ],
      },
  }
---

# YouTube Research

Search YouTube, browse channels, fetch video metadata, and extract transcripts — all from the command line. No browser or JavaScript rendering needed.

## When to use (trigger phrases)

Use this skill when the user asks any of:

- "search YouTube for …"
- "find YouTube videos about …"
- "what videos does [channel] have?"
- "list videos from [channel]"
- "summarize this YouTube video"
- "get the transcript of this video"
- "what is this video about?"
- "research [topic] on YouTube"

## Dependencies

- `python3` with `youtube-transcript-api` installed
- Search, channel listing, and metadata use YouTube's InnerTube API + RSS feeds via stdlib `urllib` — **no extra packages needed**
- `youtube-transcript-api` handles transcript/caption extraction

Install manually if needed:

```bash
pip install youtube-transcript-api
```

## Script location

The YouTube research script lives at:

```
scripts/youtube.py
```

In the ByteFang workspace container, it's at:

```
/home/node/.openclaw/workspace/scripts/youtube.py
```

## Commands

### Search YouTube

Find videos matching a search query:

```bash
python3 youtube.py search "machine learning 2026"
python3 youtube.py search "Moonshot AI latest" --max 5
python3 youtube.py search "kubernetes tutorial" --max 20 --json
```

### Browse a channel

List recent videos from any YouTube channel. Accepts `@handle`, channel URL, or channel ID:

```bash
python3 youtube.py channel @MoonshotAI
python3 youtube.py channel "https://www.youtube.com/@MoonshotAI" --max 20
python3 youtube.py channel "UCxxxxxxxxxxxxxxxxxxxxxxxx"
python3 youtube.py channel @MoonshotAI --json
```

The channel command resolves the channel ID from the handle/URL, then uses the YouTube RSS feed (most reliable, ~15 recent videos) with InnerTube API fallback for more results. No JavaScript rendering needed.

### Get video metadata

Fetch title, channel, views, likes, duration, description, and tags for a single video:

```bash
python3 youtube.py metadata "https://youtu.be/6P0uTDGDr-I"
python3 youtube.py metadata dQw4w9WgXcQ --json
```

### Fetch transcript

Get the full transcript/captions from a video (for summarization):

```bash
python3 youtube.py transcript "https://youtu.be/6P0uTDGDr-I"
python3 youtube.py transcript "https://youtu.be/6P0uTDGDr-I" --lang es
python3 youtube.py transcript "https://youtu.be/6P0uTDGDr-I" --json
```

### List available transcript languages

```bash
python3 youtube.py info "https://youtu.be/6P0uTDGDr-I"
```

## URL formats

All commands accept any of these video URL formats:

- `https://www.youtube.com/watch?v=VIDEO_ID`
- `https://youtu.be/VIDEO_ID`
- `https://www.youtube.com/shorts/VIDEO_ID`
- `https://www.youtube.com/embed/VIDEO_ID`
- Just the 11-character video ID (e.g., `dQw4w9WgXcQ`)

Channel commands accept:

- `@handle` (e.g., `@MoonshotAI`)
- Full channel URL (e.g., `https://www.youtube.com/@MoonshotAI`)
- Channel ID starting with `UC` (e.g., `UCxxxxxxxxxxxxxxxxxxxxxxxx`)
- Bare channel name (treated as `@name`)

## Research workflow

To research a topic or channel on YouTube:

1. **Search** for the topic to find relevant videos:
   ```bash
   python3 youtube.py search "topic keywords" --max 10
   ```

2. **Browse** a specific channel if you know which one:
   ```bash
   python3 youtube.py channel @ChannelHandle --max 15
   ```

3. **Get metadata** for interesting videos:
   ```bash
   python3 youtube.py metadata VIDEO_ID
   ```

4. **Fetch transcript** to read or summarize the content:
   ```bash
   python3 youtube.py transcript VIDEO_ID
   ```

5. **Summarize** the transcript for the user with key points.

## Fallback strategy

The tool has a layered fallback approach (no yt-dlp needed):

| Capability | Primary | Fallback 1 | Fallback 2 |
|-----------|---------|------------|------------|
| Search | InnerTube API | HTML `ytInitialData` scrape | Bright Data SERP |
| Channel listing | YouTube RSS feed | InnerTube browse API | — |
| Video metadata | InnerTube player API | YouTube oEmbed API | — |
| Transcripts | `youtube-transcript-api` | — | — |

All methods use stdlib `urllib` — no extra packages to install beyond `youtube-transcript-api`.

## Limitations

- **Transcripts** only work for videos with captions (auto-generated or manual). Most videos have auto-generated captions.
- **Channel RSS** returns only the most recent ~15 videos. InnerTube browse can return more.
- **Private/age-restricted** videos may not be accessible without authentication.

## Troubleshooting

If transcripts fail:

```bash
# Check available languages first
python3 youtube.py info VIDEO_URL

# Try a different language
python3 youtube.py transcript VIDEO_URL --lang ja
```

If search/channel/metadata fail, YouTube may have changed their API. Update `youtube-transcript-api`:

```bash
pip install --upgrade youtube-transcript-api
```
