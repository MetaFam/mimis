# Feature Specification: A Lightweight Wallet Connection in Place of AppKit

**Feature Branch**: `021-viem-wallet-connect`

**Created**: 2026-12-20

**Status**: Draft

**Input**: User description: "I am dissatisfied with the performance of AppKit in providing an interface to the user's wallet. I would like to remove it and replace it with something more basic built on Viem."

## Clarifications

### Session 2026-12-20

- Q: How does Mïmis reach a wallet on the visitor’s phone? → A: Phone pairing on demand: a “Phone wallet” choice in the wallet list loads a pairing connection only when chosen (a QR code on desktop, a link opening the wallet app on a phone); the pairing relay is contacted only after that choice or to restore a remembered pairing.
- Q: With phone pairing offered, what does sign in do when there is exactly one browser wallet? → A: On a desktop, always show the list (that wallet & “Phone wallet”); on a phone with a wallet in its browser, connect to it directly, & “Phone wallet” isn’t offered there.
- Q: On a phone’s ordinary browser, how does “Phone wallet” open the wallet app? → A: It fetches the wallet registry of the pairing service on demand & lists its wallet apps, each opening by its own link.
- Q: With a valid session but no wallet account on load (locked, removed, expired pairing), is the visitor signed in? → A: Yes: the session alone signs them in, & the wallet is asked for only to sign. A browser wallet locking or revoking leaves the session; the site’s Disconnect, an account switch, or ending a pairing from the phone app signs them out.
- Q: Which sign-in errors does the visitor see? → A: All of them, in the page: every failure to sign in, connect, reconnect a remembered wallet, check the session, or disconnect is shown with the reason the wallet, server or network gave, e.g. Frame’s “Permission denied, approve localhost:5173 in Frame to continue”.

## User Scenarios & Testing *(mandatory)*

### User Story 1 - A visitor signs in with their browser wallet, quickly (Priority: P1)

A visitor presses sign in (on the welcome view or in the page’s menu). On a desktop, a small list of their browser wallets, each with its name & icon, & “Phone wallet” appears, & they choose one; on a phone with a wallet in its browser, that wallet’s connection request opens straight away. Once the wallet shares an account, the wallet asks them to sign the sign-in message, & on signing they are signed in, exactly as today. Nothing heavy loads before they press the button, & the wallet’s prompt appears without a perceptible wait.

**Why this priority**: Sign-in is the only way to take part in Mïmis, & its slowness is the reason for this change.

**Independent Test**: With one wallet extension installed & no session, open the site on a desktop, press sign in, choose the wallet from the list, approve the connection & the signature; confirm the file browser for that account appears. Repeat inside a phone wallet app’s browser & confirm the connection request opens with no list.

**Acceptance Scenarios**:

1. **Given** a desktop visitor with no session & one or more browser wallets, **When** they press sign in, **Then** a list of the wallets found, by name & icon, & “Phone wallet” (where offered) is shown, & choosing a browser wallet opens its connection request.
2. **Given** a phone visitor with no session in a browser that has a wallet, such as a wallet app’s own browser, **When** they press sign in, **Then** that wallet’s connection request opens with no list, & “Phone wallet” is not offered.
3. **Given** the wallet has shared an account, **When** the visitor signs the sign-in message, **Then** they are signed in as that account, & the server-side sign-in check is unchanged.
4. **Given** a wallet that is already connected to the site but has no session, **When** the visitor presses sign in, **Then** only the signature is asked for, with no connection request.
5. **Given** any page of the site, **When** it loads with no session & no remembered pairing, **Then** no wallet-related code beyond what renders the sign-in button is fetched, & no request is made to any third-party wallet service.

---

### User Story 2 - A signed-in author publishes with the same wallet (Priority: P1)

A signed-in author opens the publish dialog & publishes. Their wallet asks them to sign the Update, as today, & the Update is published. If the wallet switches to another account while its signature request is open, they are told so, plainly, & nothing is submitted. (A switch made before publishing signs them out; see FR-007.)

**Why this priority**: Publishing is the other thing the wallet is used for; removing AppKit must not break it.

**Independent Test**: Sign in, stage a change, open the publish dialog & publish; confirm the wallet asks for one typed-data signature & the Update appears. Publish again, switch the wallet’s account while its signature request is open, then approve; confirm the mismatch note & that nothing is submitted.

**Acceptance Scenarios**:

1. **Given** a signed-in author whose wallet is on the signed-in account, **When** they publish, **Then** the wallet shows one signature request for the Update, & on signing the Update is published.
2. **Given** a signed-in author whose wallet’s signature request for an Update is open, **When** they switch the wallet to another account & approve, **Then** they see “Your wallet is connected as ⟨address⟩, but you’re signed in as ⟨address⟩.” & nothing is submitted.
3. **Given** a signed-in author whose wallet is no longer connected, **When** they open the publish dialog, **Then** they are told to connect a wallet to publish, & can do so from the dialog.

---

### User Story 3 - A returning visitor’s session & wallet are picked up without prompts (Priority: P2)

A visitor who signed in before reloads the page or comes back later. While their session lasts they are signed in, whatever their wallet’s state; if the wallet they used still shares the same account, it is shown as connected too, without any wallet prompt. The page’s menu shows their account (a shortened address) & a way to disconnect, which signs them out. A locked wallet only matters when something needs signing.

**Why this priority**: Asking for a connection or a signature on every visit would make the site tiresome, but it doesn’t block anyone.

**Independent Test**: Sign in, reload; confirm no wallet prompt appears & the account is shown as signed in. Lock the wallet & reload; confirm still signed in, with the wallet not connected. Press disconnect; confirm the session ends & sign in is offered again.

**Acceptance Scenarios**:

1. **Given** a visitor with a valid session whose wallet still shares the same account, **When** the page loads, **Then** they are shown as connected & signed in, & no wallet prompt opens.
2. **Given** a visitor with a valid session whose wallet shares no account with the site any more (locked, removed, permission revoked, or an expired pairing), **When** the page loads, **Then** they are signed in & see their own tree, with the wallet shown as not connected; publishing asks them to connect the wallet (User Story 2, scenario 3).
3. **Given** a connected, signed-in visitor, **When** they press disconnect, **Then** their session ends, the site forgets the wallet, & sign in is offered.
4. **Given** a connected, signed-in visitor, **When** they switch to another account in the wallet, **Then** they are signed out of the previous account, & sign in is offered for the new one, without asking for a signature until they press it.
5. **Given** a connected, signed-in visitor, **When** their browser wallet locks or revokes the site’s access, **Then** the wallet is shown as not connected & they stay signed in; **When** instead they end a phone pairing from the wallet app, **Then** they are signed out, as with disconnect.
6. **Given** a visitor with no session whose wallet still shares an account, **When** the page loads, **Then** the wallet is shown as connected & sign in is offered, without asking for a signature until they press it.

---

### User Story 4 - A sign-in that doesn’t finish leaves the visitor able to try again (Priority: P3)

A visitor presses sign in but has no wallet, closes the wallet list, rejects the connection, or rejects the signature. They stay where they were with a short, plain note of what happened & can press sign in again.

**Why this priority**: The existing welcome view already promises this (spec 011, User Story 4); the replacement must keep the promise, but it only matters when the first attempt fails.

**Independent Test**: From the welcome view, reject the connection request; confirm a plain note & a working second attempt. Repeat with a rejected signature, & with no wallet installed.

**Acceptance Scenarios**:

1. **Given** no browser wallet is installed & phone pairing isn’t offered on this deployment, **When** the visitor presses sign in, **Then** they see a note that a browser wallet is needed, with a link to where one can be had, & no error text.
2. **Given** the wallet list is open, **When** the visitor closes it without choosing, **Then** it closes, the welcome view’s waiting state ends, & sign in can be pressed again.
3. **Given** a connection or signature request, **When** the visitor rejects it, **Then** they see “Sign-in was cancelled.”, followed by what the wallet said, & can press sign in again.
4. **Given** a connection request already open in the wallet, **When** the visitor presses sign in again, **Then** they are told to finish or dismiss the request open in their wallet, rather than shown a generic failure.
5. **Given** any other failure to sign in, connect, reconnect a remembered wallet, check the session or disconnect, from the welcome view, the page menu or the publish dialog, **When** it happens, **Then** the visitor sees, in the page, what failed & the reason the wallet, server or network gave.

---

### User Story 5 - A visitor signs in with a wallet on their phone (Priority: P2)

A visitor whose wallet is an app on their phone chooses “Phone wallet”. On a desktop, a QR code appears; they scan it with the wallet app & approve. In a phone’s browser, they pick their wallet app from a list & it opens; they approve & return to the browser. Either way the wallet then asks them to sign the sign-in message, & from then on sign-in, publishing, account changes & disconnect work as with a browser wallet.

**Why this priority**: Many people keep their wallet only on their phone; without this they can’t take part, but browser-wallet sign-in (P1) stands without it.

**Independent Test**: On a desktop with no wallet extension, press sign in, choose “Phone wallet”, scan the QR code with a phone wallet, approve the connection & the signature; confirm the file browser for that account appears. Reload; confirm no new QR code is asked for. Repeat from a phone’s browser, choosing the wallet app from the list.

**Acceptance Scenarios**:

1. **Given** a desktop visitor with no session, **When** they choose “Phone wallet”, **Then** a QR code for pairing is shown, & scanning & approving it in a wallet app connects that app’s account.
2. **Given** a phone visitor with no session & no wallet in the browser, **When** they choose “Phone wallet”, **Then** a list of wallet apps from the pairing service’s registry is shown, by name & icon, & choosing one opens that app for approval, after which the app asks them to sign the sign-in message.
3. **Given** that list, **When** the visitor’s app isn’t in it, **Then** a generic “Other wallet” link & a copy-pairing-link control are offered.
4. **Given** a visitor signed in through a phone wallet, **When** they publish, **Then** the Update’s signature request is sent to the phone wallet app, & on approval the Update is published.
5. **Given** a visitor signed in through a phone wallet, **When** they reload the page, **Then** the pairing is restored without a new QR code or link, as long as the wallet app hasn’t ended it.
6. **Given** a visitor signed in through a phone wallet, **When** they press disconnect, or end the pairing from the wallet app, **Then** the pairing ends & they are signed out.
7. **Given** the pairing QR code or app list is shown, **When** the visitor closes it without approving, **Then** it closes as the wallet list does (User Story 4, scenario 2).
8. **Given** no page has chosen “Phone wallet” & no pairing is remembered, **When** any page loads, **Then** neither the pairing relay nor its registry is contacted & no pairing code is fetched.

---

### Edge Cases

- A wallet shares several accounts: the one the wallet marks as selected (the first it returns) is used.
- The wallet is on a network other than Ethereum mainnet: sign-in & publishing go ahead without asking to switch networks; the sign-in message names the network the wallet is on.
- A wallet that doesn’t announce itself by name, only as the browser’s single default wallet, is still offered, under a generic name.
- Two extensions both claim the default slot: each that announces itself is listed separately; the default is not listed a second time.
- The wallet that was used last is uninstalled before the next visit: the wallet is shown as not connected, without error; a valid session still signs the visitor in.
- The account switches while a publish signature is pending: the signature that comes back is checked against the signed-in account, & a mismatched one is not submitted.
- The page is rendered on the server: no wallet code runs, & the sign-in button renders in its not-connected state.
- The visitor uses a mobile browser with no wallet: “Phone wallet” is offered; if phone pairing isn’t available on this deployment, they get the no-wallet note of User Story 4, which mentions opening the site in their wallet app’s own browser.
- The pairing relay can’t be reached: choosing “Phone wallet” shows a plain note that phone wallets can’t be reached right now, & browser wallets remain usable.
- The wallet registry can’t be reached or is slow: after at most 3 seconds the app list gives way to the generic “Other wallet” link & copy-pairing-link control.
- A remembered pairing has expired or was ended from the app while the site was closed: the wallet is shown as not connected, without error or prompt; a valid session still signs the visitor in.
- A signed-in visitor connects a wallet whose account isn’t the signed-in one (e.g. to publish): it counts as an account switch, so they are signed out & offered sign in for the connected account.
- A phone visitor approves in the wallet app but the browser tab was unloaded meanwhile: on returning, the remembered pairing is restored & sign-in continues, or sign in is offered again.

## Requirements *(mandatory)*

### Functional Requirements

- **FR-001**: The site MUST remove its dependency on AppKit & every package that exists only to support it, & MUST build & run without a wallet-service project id; that id is needed only to offer phone pairing, which is hidden when it is unset.
- **FR-002**: The site MUST find the browser wallets the visitor has installed, by each wallet’s own announcement where it makes one & by the browser’s default wallet otherwise, & MUST list each found wallet once.
- **FR-003**: On sign in on a desktop, the site MUST show a list of the browser wallets found, by name & icon, & “Phone wallet” where offered, & request a connection from the one chosen, even when there is only one choice. On a phone, “Phone wallet” MUST be offered only when the browser has no wallet; with a single choice the site MUST request a connection from it directly, & with several it MUST show the list.
- **FR-004**: The site MUST sign in by the existing sign-in-with-Ethereum flow (nonce, signed message, server verification), unchanged on the server.
- **FR-005**: The publish dialog MUST request the Update’s typed-data signature from the connected wallet, & MUST refuse to sign, with the existing mismatch note, when the wallet’s account isn’t the signed-in account.
- **FR-006**: A valid session MUST sign the visitor in on load, whatever the wallet’s state. The site MUST also remember which wallet was last connected, & on load MUST check, without prompting, whether that wallet still shares an account; if it does, the wallet MUST be shown as connected.
- **FR-007**: When the wallet reports an account change, the site MUST end any session for the previous account & offer sign in, without requesting a signature until the visitor asks.
- **FR-008**: When the visitor presses disconnect, or ends a phone pairing from the wallet app, the site MUST end the session & forget the wallet. When a browser wallet reports it no longer shares an account (locked or revoked), the site MUST show the wallet as not connected & keep the session.
- **FR-009**: While signed in or connected, the page’s menu MUST show the account as a shortened address & a disconnect control, in place of the AppKit account button; while signed in without a connected wallet, it MUST also offer to connect one.
- **FR-010**: The site MUST show a plain note, & allow another attempt, when no wallet is found, the wallet list is closed, a request is rejected, or a request is already pending in the wallet, & MUST show in the page every other sign-in, connect, reconnect, session or disconnect failure with the reason its wallet, server or network gave (US4 scenario 5).
- **FR-011**: No wallet code beyond what renders the sign-in button MUST load before the visitor presses sign in or a remembered wallet is checked, & no request to a third-party wallet service MUST be made except to the phone-pairing relay & its wallet registry, after the visitor chooses “Phone wallet” or to restore a remembered pairing.
- **FR-012**: The welcome view & the page menu MUST keep offering sign in, reporting failures & cancellations, & reflecting the signed-in account as they do today, needing no change beyond the replaced account button.
- **FR-013**: The site MUST offer phone pairing as a “Phone wallet” choice, showing a QR code on desktop & on a phone a list of wallet apps, fetched from the pairing service’s registry when chosen, each opening its app by its own link, with a generic link & copy-link fallback; its code MUST load only when it is chosen or a remembered pairing is restored, & a paired wallet MUST serve sign-in, publishing, account changes & disconnect as a browser wallet does.

### Key Entities

- **Discovered Wallet**: A browser wallet found on the page, or the “Phone wallet” choice; its display name, icon, a stable identifier to remember it by, & the means to send it requests.
- **Wallet Connection**: The chosen wallet & the account it shares with the site; present or absent, & changed by the wallet’s account & disconnect reports; independent of the session, except that a connected account other than the signed-in one ends the session.
- **Remembered Wallet**: The identifier of the wallet last connected, kept in the browser between visits so it can be checked without a prompt; forgotten on disconnect.
- **Wallet App Entry**: A wallet app from the pairing service’s registry: name, icon, & the link that opens it with a pairing request; fetched per visit, not kept.
- **Phone Pairing**: A link between the site & a wallet app on a phone, made by QR code or app link through the pairing relay; it lasts across visits until either side ends it or it expires.

## Success Criteria *(mandatory)*

### Measurable Outcomes

- **SC-001**: The wallet code the browser downloads before “Phone wallet” is chosen is at least 90% smaller than today’s; the phone-pairing code, fetched only on that choice, is excluded.
- **SC-002**: On a typical laptop with one wallet installed, the wallet list appears under 0.2 seconds after pressing sign in, & the wallet’s connection or signature prompt under 1 second after choosing it.
- **SC-003**: Loading any page with no session & no remembered pairing makes zero requests to third-party wallet services (today’s AppKit makes several).
- **SC-004**: A returning visitor with a valid session is signed in on reload with no wallet prompt in 100% of trials, whether the wallet is unlocked, locked, or absent.
- **SC-005**: Every existing sign-in & publish test passes, with tests added for wallet discovery, the wallet list, account change, disconnect, & each failure note.
- **SC-006**: The site’s initial load time with no session is no slower than today’s, & the time until the sign-in button responds is shorter.
- **SC-007**: A desktop visitor with a phone wallet can go from pressing sign in to signed in, scanning one QR code, in under 30 seconds.

## Assumptions

- “Something more basic” means browser-extension (injected) wallets & phone pairing; email & social logins, swaps, on-ramps & AppKit’s other extras are dropped.
- Phone pairing uses the WalletConnect relay, the de facto standard that phone wallet apps support; its project id stays a deployment setting, now optional.
- Ethereum mainnet stays the only network named; no network-switching prompt is added, since the Update signature names no network & the sign-in message records whichever network the wallet is on.
- Wallets are found by the announcement standard that current browser wallets support, with the browser’s single default wallet as a fallback for older ones.
- The remembered wallet is kept in the browser’s local storage; it is an identifier, not private data, so Principle I is unaffected.
- The server’s nonce, verify, whoami & logout endpoints are reused as they are.
- The wallet list is a small dialog in the site’s own style, following the dialog layout of spec 015.
- The in-progress change to the sign-in component (reacting to the account’s state rather than the wallet dialog’s events) reflects the behavior this replacement must keep: a wallet that reconnects on load without any event is still picked up.
