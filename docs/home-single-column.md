# Home cards in one column (unpublished candidate)

The 700 CSS-pixel breakpoint previously placed home cards in two columns,
including unfolded phones. Limit the home-specific desktop grid rules to hover-capable fine pointers;
keep touch-first home screens in one column. Surface/tablet touch contexts use
one column; fine-pointer desktop contexts retain two columns. The calendar retains its existing wide layout.
The month pending card and upcoming ten-day cash-flow card remain separate;
markup, calculation, storage, Google synchronization and authentication are unchanged.

Validation against main d52cff8:
- `node tests/home-layout-browser.cjs`: 9 viewport cases, 320/390/699/700/822/1100/912/1368/1440 CSS px.
- Touch portrait/landscape and desktop pointer contexts, real index entry with external traffic blocked.
- Card visibility, touch card order/equal width, desktop grid, no horizontal overflow, calendar navigation and return, reload, legacy storage preservation, no browser errors.
- `node --test tests/*.test.cjs`: 344 passing in the normal process environment. Restricted sandbox initially blocked process spawning (EPERM); that run was not counted as passing.
- Screenshots inspected at 320, 822 and 1368 px. Synthetic empty data only; physical Fold/Flip/Surface and real Google are not tested.

This PR is source-only and not released. No existing bundle, version or worker is
changed. Before a separately approved publication, assign the next free release
version, refresh CSS references and service-worker cache following the existing
release process, verify update/data retention, and retain old bundles unchanged.
