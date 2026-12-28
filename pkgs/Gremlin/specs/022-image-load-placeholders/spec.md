# Feature Specification: Image Load Placeholders

**Feature Branch**: `022-image-load-placeholders`

**Created**: 2026-12-28

**Status**: Draft

**Input**: User description: "When images are being loaded, begin by displaying `#lib/assets/image.svg?url`, and once it has loaded, replace it with the actual image if successful or `#lib/assets/image.broken.svg?url` if there is an error loading."

## User Scenarios & Testing *(mandatory)*

### User Story 1 - See that an image is on its way (Priority: P1)

A user opens a folder, a search, or a file whose pictures come from the network: thumbnails in the file browser's list and tiles, content previews, candidate choices, search thumbnails. Some of these take seconds to arrive. Today the user sees an empty box or a collapsed gap there until each image arrives, and the layout shifts as images appear. With this feature, every such image first shows a generic "image" placeholder picture right away, and each one swaps to its real picture as soon as that picture has fully arrived.

**Why this priority**: Slow network images are the common case for content-addressed data, and a blank space looks like a missing or broken item. A placeholder tells the user that something is there and still coming.

**Independent Test**: Throttle the network, open a folder holding image files, and check that each thumbnail shows the placeholder at once and changes to its real picture when that picture finishes loading.

**Acceptance Scenarios**:

1. **Given** a folder of image files whose pictures have not yet arrived, **When** the user opens it, **Then** every thumbnail shows the placeholder picture before any real picture arrives.
2. **Given** a thumbnail showing the placeholder, **When** its real picture finishes loading, **Then** the placeholder is replaced by the real picture in the same spot, with no partly drawn picture shown in between.
3. **Given** an image that is already in the browser's cache, **When** the user opens its folder, **Then** the real picture shows with no visible flash of the placeholder.

---

### User Story 2 - Know when an image could not be shown (Priority: P1)

A picture fails to load: its data cannot be fetched, the request times out, or the bytes are not a picture the browser can draw. Today the user sees the browser's own broken-image glyph, or nothing, depending on the browser. With this feature, the placeholder is replaced by a clear "broken image" picture, so the user knows the load is over and has failed rather than still going.

**Why this priority**: Without this, a failed load looks the same as one still loading, and the user waits for nothing. It ships together with Story 1, since the placeholder needs a defined end state.

**Independent Test**: Point an image entry at content that cannot be fetched and check that the placeholder is replaced by the broken-image picture.

**Acceptance Scenarios**:

1. **Given** an image showing the placeholder, **When** its load fails, **Then** the placeholder is replaced by the broken-image picture.
2. **Given** an image that has a designated fallback picture of its own (for example, a folder icon in place of a folder's missing thumbnail, or the root icon in place of a missing profile picture), **When** its load fails, **Then** that fallback is shown rather than the broken-image picture.
3. **Given** an image whose designated fallback also fails to load, **When** that fallback fails, **Then** the broken-image picture is shown.

---

### User Story 3 - Keep working while images load (Priority: P2)

While an image shows its placeholder or broken-image picture, the user can still do everything they could do with the real picture: click it to navigate, drag it to move or mount content, open its context menu, and read its alternative text with assistive technology.

**Why this priority**: Images in the file browser are also navigation and drag handles. If the placeholder blocked these, slow images would slow down the user's work, not just their view.

**Independent Test**: Throttle the network, and while a tile still shows its placeholder, drag it onto a breadcrumb and click it; both work exactly as they do once the picture has loaded.

**Acceptance Scenarios**:

1. **Given** a tile showing the placeholder, **When** the user clicks it, **Then** it navigates to the same place the loaded picture would.
2. **Given** a tile showing the placeholder or the broken-image picture, **When** the user drags it, **Then** the drag carries the same item as it would with the real picture.
3. **Given** any image showing the placeholder or the broken-image picture, **When** a screen reader reaches it, **Then** it announces the same alternative text as for the real picture.

### Edge Cases

- An image's source changes while it is still loading (the user navigates, or the entry's chosen content changes): the placeholder shows again for the new source, and a late result from the old source MUST NOT replace it.
- An image is removed from the page before it finishes loading: nothing is shown or reported for it afterwards.
- An image has no source at all (an entry with nothing to show): it keeps today's behavior, such as showing its text label, and no placeholder appears.
- Many images load at once (a large folder): each image's placeholder is replaced on its own, as soon as that image is done, not when all are done.
- Images the file browser loads only as they scroll into view: they show the placeholder until they are scrolled near and loaded, and loading still waits until they are near.
- The placeholder or broken-image picture itself fails to load: the image is left empty with its alternative text, and no loop of retries starts.

## Requirements *(mandatory)*

### Functional Requirements

- **FR-001**: Each image fetched from the network (content thumbnails and previews, candidate choices, search thumbnails, profile pictures, and the phone wallet apps' icons from the wallet registry) MUST show the placeholder picture from the moment it appears until its own load ends.
- **FR-002**: When an image's real picture has loaded successfully, the system MUST replace the placeholder with it, and MUST NOT show the real picture partly drawn before then.
- **FR-003**: When an image's real picture fails to load, the system MUST replace the placeholder with the broken-image picture, unless the image has a designated fallback picture, which MUST be tried first.
- **FR-004**: When an image's designated fallback also fails, the system MUST show the broken-image picture.
- **FR-005**: When an image's source changes before its load ends, the system MUST show the placeholder again and MUST apply only the outcome of the newest source.
- **FR-006**: Clicking, dragging, context menus and alternative text MUST behave the same whether an image shows its placeholder, its broken-image picture, or its real picture.
- **FR-007**: Images that the interface ships with (its own icons, spinners and logo) MUST NOT show the placeholder.
- **FR-008**: Images already cached by the browser MUST show their real picture without a visible flash of the placeholder.
- **FR-009**: Images currently loaded only as they near the screen MUST still wait to load until they are near the screen.
- **FR-010**: The placeholder and broken-image pictures MUST be the project's existing `image.svg` and `image.broken.svg` artwork.
- **FR-011**: The placeholder and broken-image pictures MUST fill the space set aside for the image, so swapping one for the other does not move what is around it. A file's full view sets aside only the image's height, so there the picture's width MAY change when it arrives, but nothing above or below it moves.

### Key Entities

- **Image load state**: For each image on screen, one of *loading*, *loaded* or *failed*, tied to that image's current source. It decides whether the placeholder, the real picture, a fallback, or the broken-image picture is shown.
- **Designated fallback**: An optional picture that a particular kind of image already uses when its own picture is missing (folder icon, root icon). It is tried before the broken-image picture.

## Success Criteria *(mandatory)*

### Measurable Outcomes

- **SC-001**: On a throttled connection, 100% of network images show a picture (placeholder, real or broken) from the first moment they appear; no empty boxes or browser broken-image glyphs are seen.
- **SC-002**: Each image's placeholder is replaced within one tenth of a second of that image's load ending, whether it succeeds or fails.
- **SC-003**: Images that are already cached show their real picture with no placeholder visible to the eye on repeat visits.
- **SC-004**: Nothing around an image moves when its placeholder is replaced, in the file browser's list and tile views, the choices table, search results, and the breadcrumbs. In a file's full view, nothing above or below the image moves.
- **SC-005**: Every click, drag and context menu action that works on a loaded image also works on that image while it shows its placeholder or broken-image picture.

## Assumptions

- The placeholder and broken-image artwork are already in the project at `src/assets/image.svg` and `src/assets/image.broken.svg`. The description names them as `#lib/assets/…`, but the project reaches that folder through its `#assets/…` import alias, and that is the artwork meant.
- "Images being loaded" means images whose pictures come over the network: IPFS content, profile pictures, and the phone wallet apps' icons. Browser wallets announce their icons inline with no fetch, so those are excluded, like the interface's own icons. The interface's own bundled icons load at once and are excluded too (FR-007).
- Fallbacks already in place (the folder icon for a folder with no thumbnail, the root icon for a missing profile picture) keep precedence over the broken-image picture, since they say more about what the item is.
- Video, embedded documents and other non-image media are out of scope; only pictures are covered.
- A failed image is not retried automatically. A reload or new navigation tries it again.
- The broken-image picture gives no extra error detail. Its alternative text stays the image's own.
