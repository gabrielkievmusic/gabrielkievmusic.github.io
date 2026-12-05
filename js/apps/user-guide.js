/* Auxiliary function to sort the items in the Table of Contents */
function sortTOC() {
    const sortableLists = document.querySelectorAll('.toc-list[data-sort="alpha"]');

    sortableLists.forEach(list => {
        const tocItems = Array.from(list.querySelectorAll('.toc-item'));

        tocItems.sort((a, b) => {
            const nameA = a.textContent.trim().toLowerCase();
            const nameB = b.textContent.trim().toLowerCase();
            return nameA.localeCompare(nameB);
        });

        tocItems.forEach(item => list.appendChild(item));
    });
}

export function initUserGuide() {
    const sideToc = document.getElementById('user-guide-toc');
    const tocToggle = document.getElementById('toc-toggle');
    const tocToggleLabel = tocToggle?.querySelector('.toc-toggle-label');
    const entryPage = document.querySelector('#user-guide-window .entry-page');

    const tocItems = document.querySelectorAll('.toc-item');
    const guideSections = document.querySelectorAll('.guide-section');

    if (tocItems.length === 0) return;

    sortTOC();

    // Sincroniza o texto da barra mobile com o item ativo inicial
    const initialActive = document.querySelector('.toc-item.active');
    if (initialActive && tocToggleLabel) {
        tocToggleLabel.textContent = `Index: ${initialActive.textContent.trim()}`;
    }

    // Abre/fecha a gaveta no mobile
    if (tocToggle && sideToc) {
        tocToggle.addEventListener('click', () => {
            const isOpen = sideToc.classList.toggle('is-open');
            tocToggle.setAttribute('aria-expanded', String(isOpen));
        });
    }

    tocItems.forEach(item => {
        item.addEventListener('click', () => {
            tocItems.forEach(i => i.classList.remove('active'));
            guideSections.forEach(s => s.classList.remove('active'));

            item.classList.add('active');

            const targetId = item.getAttribute('data-target');
            const targetSection = document.getElementById(targetId);

            if (targetSection) {
                targetSection.classList.add('active');
            }

            // Update mobile bar and collapse on choice
            if (tocToggleLabel) {
                tocToggleLabel.textContent = `Index: ${item.textContent.trim()}`;
            }
            if (sideToc && tocToggle) {
                sideToc.classList.remove('is-open');
                tocToggle.setAttribute('aria-expanded', 'false');
            }

            // Put section text back on top
            if (entryPage) {
                entryPage.scrollTop = 0;
            }
        });
    });
}