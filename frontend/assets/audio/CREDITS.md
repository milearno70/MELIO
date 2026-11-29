# Audio credits

No third-party audio tracks are included yet. Add only audio you have permission to use.

For each track, place the file under this folder, add it to `music-library.json`, and record its source and license below. The manifest's `src` path is relative to this folder (for example, `lofi/track-name.mp3`). Supported formats are MP3, OGG, WAV, M4A, AAC, and WebM audio.

Add a track to its category as an object like this:

```json
{
  "lofi": [
    { "id": "lofi-01", "title": "Track title", "src": "lofi/track-name.mp3" }
  ]
}
```

Keep the track ID unique within its playlist, and use only files inside this folder.

| File | Track title | Creator / source URL | License and license URL | Notes |
| --- | --- | --- | --- | --- |

White noise is generated locally in the browser with the Web Audio API; it uses no audio file.
