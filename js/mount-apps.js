/* Import each app's HTML file from the 'html/apps/' folder */
import aboutHTML from '../html/apps/about.html?raw';
import easelHTML from '../html/apps/easel.html?raw';
import mailHTML from '../html/apps/mail.html?raw';
import radioHTML from '../html/apps/radio.html?raw';
import settingsHTML from '../html/apps/settings.html?raw';
import userGuideHTML from '../html/apps/user-guide.html?raw';
import thermalGranulatorHTML from '../html/apps/thermal-granulator.html?raw';

// Load all user guide pages from the 'html/guide/' folder
const guideModules = import.meta.glob('../html/guide/*.html', {
    query: '?raw',
    import: 'default',
    eager: true
});

/* Mount the HTML into the desktop div in index.html */
export function mountDesktopApps(isMobile = false) {
    const desktop = document.getElementById('desktop');
    if (!desktop) return;

    // If it's the mobile version, load only certain apps
    const apps = isMobile
        ? [aboutHTML, radioHTML, mailHTML, userGuideHTML]
        : [aboutHTML, easelHTML, mailHTML, radioHTML, settingsHTML, thermalGranulatorHTML, userGuideHTML];

    desktop.insertAdjacentHTML('beforeend', apps.join('\n'));

    // Inject user guide pages
    const guideEntryPage = document.querySelector('#user-guide-window .entry-page');
    if (guideEntryPage) {
        const allGuideSections = Object.values(guideModules).join('\n');
        guideEntryPage.insertAdjacentHTML('beforeend', allGuideSections);
    }
}