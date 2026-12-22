# Security

Please report a vulnerability privately: open the repository's **Security** tab and choose
"Report a vulnerability" (GitHub's private advisories). Do not open a public issue for it.

Say what is affected (a command, the video page, the recording page or an exported interactive
page), how to reproduce it and what it lets someone do. We answer as soon as we can and credit the
reporter in the fix unless asked not to.

What counts most here:

- the video page or the recording page answering a request from another site or another
  computer (both listen on 127.0.0.1 and check the origin);
- a file written or read outside the tool's folder through a video name, a version name or a
  path in `data.json`;
- a download that the tool runs without checking it, or anything that sends a user's videos,
  voices or recordings off the computer.
