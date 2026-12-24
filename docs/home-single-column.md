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

Release candidate 1.2.69 (not published): index badge and JS/CSS references,
worker VERSION/CORE and papa-hub-static-1.2.69, build target, release assertion,
and a new bundle are aligned. The 1.2.68 bundle is byte-for-byte unchanged.
Worker lifecycle behavior is unchanged; an open old document is not considered updated.

`node tests/home-release-upgrade.cjs` serves the exact d52cff8 / 1.2.68 files
before switching to the candidate. Normal and 800 ms delayed fetch scenarios
verify old tab retention, closing all tabs, online/offline reopening, controller
and cache version, cached CSS/bundle bytes, touch home one-column layout,
financial history, receipt Blob and localStorage sentinel preservation.
No user data, real Google, physical devices or production deployment were used.

After approval, recheck main and release-version availability before merge and
publication. Keep old bundles. No storage reset or reinstall is required; save
editing work, close all PAPA tabs and reopen online, confirm 1.2.69 before use.
Rollback preparation: retain the previous source commit and immutable bundle;
a corrective release must use a fresh cache version and rerun update tests.
Actual deployment and rollback have not been performed.
