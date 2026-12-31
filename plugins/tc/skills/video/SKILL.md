---
name: video
description: Watches a video from a link or file and gets its words and a few pictures. Use when a message shares a video or a post that's mostly one (YouTube, X, any clip) to look at, summarize, or use as a reference, or when gathering visual or motion references from videos.
---

# Watching a video

Work in a new folder in your scratchpad, in Bash. It takes `yt-dlp`, `ffmpeg`, and for YouTube Deno, which `yt-dlp` finds by itself; say which one is missing. `yt-dlp` and Deno are for my own computers, never a work one. Never pass a browser's cookies or a sign-in.

1. **Words first:** `yt-dlp --ignore-config --no-playlist --skip-download --write-subs --write-auto-subs --sub-langs en --sub-format json3 -o clip 'URL'`, then `jq -r '[.events[]|select(.segs)|{t:(.tStartMs/1000|floor),s:([.segs[].utf8]|join("")|gsub("\\s+";" ")|gsub("^ | $";""))}|select(.s!="")]|group_by(.t/30|floor)[]|"\(.[0].t)s \([.[].s]|join(" "))"' clip.en.json3`. With no captions, say the sound wasn't heard. An X post has none, so skip to step 2 and read its words as `.tweet.text` from the same address.
2. **The clip, small:** `yt-dlp --ignore-config --no-playlist -f 'bv*/b' -S res:360 -o video 'URL'`, or `res:720` to read small text. For an X post, which `yt-dlp` often can't open: `curl -sS -o video "$(curl -sS https://api.fxtwitter.com/status/<id> | jq -r '[.tweet.media.videos[0].formats[]|select(.container=="mp4")]|(.[1]//.[0]).url')"`.
3. **One sheet of the whole clip:** `ffmpeg -v error -y -i video -vf "fps=16/$(ffprobe -v error -show_entries format=duration -of csv=p=0 video),scale=384:384:force_original_aspect_ratio=decrease,tile=4x4" -frames:v 1 sheet.jpg`. Picture n of 16 is from about (n − ½) × length / 16.
4. **Closer where it matters:** `ffmpeg -v error -y -ss <start> -t <seconds> -i video -vf "fps=8/<seconds>,scale=640:-2,tile=2x4" -frames:v 1 close.jpg`. For motion, keep it to about a second. A `crop=` before `scale` zooms in on one part.

Slides and hard cuts read better from scene changes, as `~/.claude/references/ui-checks.md` says under Reproducing a reported bug. If YouTube fails, `yt-dlp` is usually just old, so offer to upgrade it. Delete `video` when you're done, unless I want it kept.
