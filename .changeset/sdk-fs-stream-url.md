---
"@edenapp/sdk": minor
"@edenapp/types": minor
"@edenapp/client": minor
---

Add `fs.streamUrl(handle)`, which returns an `eden-file:` URL for a file handle opened for reading. App views can use the URL in media elements or `fetch()` to stream and seek large files with HTTP range requests, without loading the complete file. The response declares the media type from the file extension, or from the file content when the extension is unknown. The URL works only in the view that requested it and stops working when the handle closes. DLC resource URLs also answer range requests.
