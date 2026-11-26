# Shopify Checkout Address Autofill (Chrome MV3)

## What it does
- Lets the user select only a country and, where available, a state/province.
- On button click, searches Photon (OpenStreetMap-derived) for mapped street/place records in that country/state.
- Selects one matching real map record automatically and attempts to fill address line 1, address line 2, city, state/province, country and postal code (only if present in the source record).
- Does not ask the user for a ZIP/postal code, city, street or phone number.
- Does not generate, request, or fill a phone number.

## Important limitations / safe use
- A country and state alone do not identify a unique deliverable address. The extension picks one matching mapped record returned by Photon; it may be a street/place rather than a verified residential delivery address. Do not use it for an actual order or shipment unless you are authorized to use that address and have verified it.
- The extension does not invent missing house numbers, postal codes or other address parts. If map coverage is insufficient, no suitable result may be found.
- Photon/OpenStreetMap coverage varies by country. State subdivision names in the bundled ISO dataset may not exactly match names used in map data.
- Shopify checkout markup varies. The extension fills standard visible inputs/selects it can identify. It cannot bypass checkout restrictions, closed shadow roots, inaccessible fields, or Shopify's internal validation. Review all fields manually.
- This is a browser-side helper, not an official Shopify integration. It does not submit orders.

## Install in Chrome
1. Extract `shopify-address-autofill.zip` to a permanent folder.
2. Open `chrome://extensions`.
3. Enable **Developer mode**.
4. Click **Load unpacked**.
5. Select the extracted `shopify-address-autofill` folder (the folder containing `manifest.json`).
6. Pin the extension from Chrome's Extensions menu.

## Use
1. Open a Shopify checkout at the contact/address step.
2. Click the extension icon.
3. Select a country and optionally a state/province.
4. Click **Find & Fill Address**.
5. Review all fields. ZIP/postal code is populated only when present in the map record; phone is never modified.

## Data sources
- Address lookup: Photon API (`https://photon.komoot.io`), based on OpenStreetMap data.
- Country/state list: bundled ISO 3166 data.
- Attribution: © OpenStreetMap contributors, https://www.openstreetmap.org/copyright

## Privacy
The selected country/state search is sent to Photon. The extension does not collect or send a phone number. It does not store search results.
