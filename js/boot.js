import { isMobile } from "./main";
import mobileBootHTML from "../html/mobile-boot-screen.html?raw"

const bootScreen = document.querySelector('.boot-screen');
const desktop = document.getElementById('desktop');
const bootTransitionScreen = document.getElementById('boot-transition');
const terminalOutput = document.getElementById('terminal-output');

const OSversion = 'v0.1.0';
const MOBILE_BOOT_MODE = 'full'; // to test boot on different versions; 'skip', 'pocket' or 'full'

/* Boot messages */
// Desktop
const bootMessages = [  
    'GKM BIOS ' + OSversion + ' Copyright © 2026',
    '|-----------------------------',
    '|Initializing system...',
    '|Mounting file system... [OK]',
    '|',
    '|Initializing sound card...',
    '|Loading audio drivers...',
    '|Loading synthesizer modules...',
    '|Loading effects modules...',
    '|Loading simulations...',
    '|',
    '|Mounting radio receiver... [OK]',
    '|Establishing network connection... [OK]',
    '|Checking for updates...',
    '|Loading info files...',
    '|Mounting contact protocols...',
    '|Portfolio loaded successfully.',
    '|',
    '|Loading desktop environment...',
    '|Starting Graphical User Interface...',
    '|All systems operational. Welcome to Gabriel Kiev\'s Music Operating System ' + OSversion + '!'
];
// Mobile
const mobileBootMessages = [  
    'GKM BIOS ' + OSversion + ' [POCKET MODE] Copyright © 2026',
    '|-----------------------------',
    '|Initializing portable system...',
    '|Loading audio drivers...',
    '|Loading effects modules...',
    '|Loading simulations...',
    '|',
    '|Establishing network connection... [OK]',
    '|Checking for updates...',
    '|Loading info files...',
    '|Mounting contact protocols...',
    '|Portfolio loaded successfully.',
    '|',
    '|Loading portable environment interface...',
    '|All systems operational. Welcome to Gabriel Kiev\'s Portable Music Operating System ' + OSversion + '!'
];

// Active version for messages
let activeMessages = bootMessages;
let isMobileDevice = false;

function typeTerminalOutput(index) {
    if (index >= activeMessages.length) {
        // End delay
        setTimeout(initializeOS, 666);
        return;
    }

    // New line
    const line = document.createElement('p');
    line.textContent = activeMessages[index];
    terminalOutput.appendChild(line);

    // Random delay time [2, 150]ms
    const delay = Math.random() * 148 + 2; 
    
    // Delay and call next line
    setTimeout(() => typeTerminalOutput(index + 1), delay);
}

function initializeBoot() {
    bootScreen.style.display = 'none';

    if (MOBILE_BOOT_MODE === 'skip') {
        initializeOS();
        return;
    }

    bootTransitionScreen.style.display = 'block';
    typeTerminalOutput(0);
}

function initializeOS() {
    bootTransitionScreen.style.display = 'none';
    desktop.classList.add('crtSwitch');
    desktop.style.display = 'grid';

    // Desktop version
    if (!isMobileDevice) {
    
        // Preload hover images
        const hoverIcons = [
            './images/icons/easel-hover-icon.png',
            './images/icons/open-book-icon.png',
            './images/icons/mail-open-icon.png'
        ];
    
        hoverIcons.forEach((src) => {
            const img = new Image();
            img.src = src;
        });
    
    }

}

export function initBoot() {
    isMobileDevice = isMobile;

    if (isMobile) {
        bootScreen.innerHTML = mobileBootHTML;

        activeMessages = MOBILE_BOOT_MODE === 'full'
            ? bootMessages
            : mobileBootMessages;
    }

    bootScreen.addEventListener('click', initializeBoot, { once: true });
}

