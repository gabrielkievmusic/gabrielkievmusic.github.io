// Z-Index logic    
export let highestZIndex = 10;
export function bringToFront(windowElement) {
    highestZIndex++;
    windowElement.style.zIndex = highestZIndex;

    // Sets as active window
    document.querySelectorAll('.window').forEach(w => {
        w.classList.remove('is-active-window');
    });
    windowElement.classList.add('is-active-window');
}

export function initWindows() {
    /* Setup all window functionality */
    const allWindows = document.querySelectorAll('.window');
    allWindows.forEach(win => {
        // Get program name
        const appName = win.id.replace('-window', '');

        // Get button elements
        const closeBtn = document.getElementById(`close-${appName}`);
        const infoBtn = win ? win.querySelector('.info-btn') : null;

        // Focus
        win.addEventListener('pointerdown', () => bringToFront(win));

        // Close button
        if (closeBtn) {
            closeBtn.addEventListener('click', () => {
                win.style.display = 'none';
            });
        }

        // Info button
        if (infoBtn) {
            infoBtn.addEventListener('click', () => {
                const guideWindow = document.getElementById('user-guide-window');
                if (!guideWindow) return;

                // Open User Guide and Bring to Front
                guideWindow.style.display = 'flex';
                bringToFront(guideWindow);

                // Get the target guide page via info button 'data-target' attribute or appName as a fallback
                const targetId = infoBtn.getAttribute('data-target') || `guide-${appName}`;

                // Selects the corresponding User Guide entry
                const tocItem = document.querySelector(`.toc-item[data-target="${targetId}"]`);
                if (tocItem) {
                    tocItem.click();
                } else {
                    console.warn(`Guide page not found for target ID "${targetId}"`);
                }
            });
        }

    });


    /* Window opening logic via data-app attribute */
    const appTriggers = document.querySelectorAll('[data-app]');
    appTriggers.forEach(trigger => {
        const appName = trigger.dataset.app;
        const win = document.getElementById(`${appName}-window`);
        if (!win) return;

        // Open and bring to front
        trigger.addEventListener('click', () => {
            win.style.display = 'flex';
            bringToFront(win);
        });
    });

    /* Initialize window drag functionality (if not on mobile version) */
    if (!document.documentElement.classList.contains('is-mobile')) {
        initWindowDrag(allWindows);
    }
}

function initWindowDrag(allWindows) {
    let activeWindow = null;
    let offsetX = 0;
    let offsetY = 0;

    allWindows.forEach(win => {
        const header = win.querySelector('.window-header');
        if (!header) return;

        /* Click header to start dragging */
        header.addEventListener('mousedown', (e) => {
            if (e.target.closest('button')) return;

            e.preventDefault();  // to stop text selection

            activeWindow = win;

            /* Get coords */
            const style = window.getComputedStyle(win);
            const currentLeft = parseFloat(style.left)
            const currentTop = parseFloat(style.top)

            /* Calculate offset from click spot to window corner */
            offsetX = e.clientX - currentLeft;
            offsetY = e.clientY - currentTop;
        });
    });

    /* Mouse moving */
    document.addEventListener('mousemove', (e) => {
        if (!activeWindow) return;
        
        // Get window and position
        const container = activeWindow.offsetParent || document.getElementById('desktop');
        const halfW = activeWindow.offsetWidth / 2;
        const halfH = activeWindow.offsetHeight / 2;
        const margin = 0;

        // Limit to desktop border
        const minLeft = halfW + margin;
        const maxLeft = Math.max(minLeft, container.clientWidth - halfW - margin);
        const minTop = halfH + margin;
        const maxTop = Math.max(minTop, container.clientHeight - halfH - margin);

        // Calculate position
        const newLeft = Math.min(Math.max(e.clientX - offsetX, minLeft), maxLeft);
        const newTop = Math.min(Math.max(e.clientY - offsetY, minTop), maxTop);

        activeWindow.style.left = `${newLeft}px`;
        activeWindow.style.top = `${newTop}px`;
    });

    /* Mouse released */
    document.addEventListener('mouseup', () => {
        activeWindow = null;
    });

}