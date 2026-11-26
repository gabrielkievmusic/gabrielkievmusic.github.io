# MOS — Music Operating System

**Interactive Music, Sound Design & Creative Coding Portfolio**

**Live System:** [gabrielkievmusic.github.io](https://gabrielkievmusic.github.io) · **Current Build:** `v0.1.0`

[![MOS Desktop Preview](./.github/preview.gif)](https://gabrielkievmusic.github.io)

## Overview

The **MOS (Music Operating System)** is an interactive website built to be a digital portfolio where I can showcase my work as a musician, sound designer and creative programmer. But it is also an immersive, retro-inspired desktop environment designed around music, where anyone can explore different forms of sound synthesis and the interface itself acts as a generative musical instrument.

This site combines original compositions and sound effects, curated radio streams, real-time shaders and a custom Web Audio API engine running entirely in the browser.

Drawing inspiration from the days when the internet was a place of expression and exploration, instead of fast-served algorithm-curated dopamine drops, this is my attempt to do my part in the generational task of repopulating the digital space with art, creativity and human connection. 

## Installed Modules

* **Desktop & Generative UI:** A desktop environment enhanced by generative tones that turn the navigation experience into subtle, ever-changing ambient music.

* **Cymatic Easel:** An interactive visual shader canvas featuring a mathematically modeled Chladni plate simulation driven by a custom additive synthesizer made via Web Audio API.

* **Radio:** A skeuomorphic AM/FM radio with many stations, where you can listen to my own music alongside tracks from independent artist friends.

* **System Settings:** A global audio mixer for the system, alongside a chromatic root-note and scale selector that dynamically retunes the entire OS in real time.

* **About Me & User Guide:** Portfolio background, links, contact information, and contextual system documentation.

## Under the Hood

This project is also my first experience in web development, so the source code is a constant work in progress. I tried to build it from the ground up, with minimal dependencies and focusing on the audio aspects of it:

* **Audio Engine:** Native **Web Audio API** featuring custom bus routing, a shared global reverb, portamento drone synthesis, and `<audio>` streaming (`MediaElementSource`) for playback with low memory cost.

* **Decoupled State Communication:** Modules communicate cleanly via native browser `CustomEvent` dispatching (e.g., global scale updates and audio focus management).

* **Visuals & Styling:** Custom shader rendering and custom SVG filters paired with a modular **SCSS** architecture.

* **Build & Delivery:** Bundled with **Vite**, automated deployment via **GitHub Actions**, and external media streaming hosted on **Cloudflare R2** Object Storage.

## Running Locally

If you want to study or experiment with the codebase locally:

```bash
# 1. Clone the repository
git clone https://github.com/gabrielkievmusic/gabrielkievmusic.github.io.git
cd gabrielkievmusic.github.io

# 2. Install dependencies
npm install

# 3. Start the Vite development server
npm run dev

```

To generate an optimized production build inside `dist/`:

```bash
npm run build
npm run preview

```

## Roadmap (`v0.1.0` → Future Releases)

MOS is under active development. Planned modules and structural upgrades include:

* **MOS Pocket (Mobile Mode):** Mobile-friendly version, with streamlined interface and functionality.

* **System Recorder:** Internal audio recorder capturing live system buses into in-memory audio files.

* **Skeuomorphic File Explorer:** A file system to browse user-generated recordings and archival logs.

* **Inter-App Patching & ADSR Keyboard:** A routing layer allowing modules and envelopes to modulate parameters across different apps.

## System Notes & Known Quirks

As this is an early build, it is expected to encounter some quirks and bugs while exploring the system. Nevertheless, you are encouraged to explore and feel free to provide any feedback you wish via the contact info below or via the internal `Mail` module.

## Contact & Links

* **Portfolio:** [gabrielkievmusic.github.io](https://gabrielkievmusic.github.io)

* **SoundCloud:** [Gabriel Kiev](https://soundcloud.com/gabriel-kiev-375092820)

* **Email:** [gabrielkievmusic@gmail.com](mailto:gabrielkievmusic@gmail.com)

### Credits

* Guest tracks featured on the Radio stations belong to their respective artists, with direct links available in the Radio interface while playing.

* Typography: VT323 by Peter Hull (via Google Fonts, SIL OFL).

While this is a personal project that I run by myself, I wouldn't be doing it if it weren't for the community around me, so I must thank:

* RØN, for the constant support, guidance and help with many of the visual aspects of this website, including much of the pixel art;

* My band ANOMNIA and its beautiful members: Ricardo, Zeh Antunes, DJ Sem Futuro & Afonso.

## License & Copyright

This repository contains a mix of open-source code and proprietary artistic content. Please read the specific usage rights for each carefully:

### 1. Code & Functionality (MIT License)

All programming code, scripts, stylesheets, and shaders (specifically files inside `js/`, `scss/`, and `index.html`) are released under the [MIT License](LICENSE). You are free to use, study, modify, and distribute the technical implementation to build your own projects or generate your own music.

### 2. Original Music, Audio & Artwork (All Rights Reserved)

All **original** pre-recorded audio files, compositions, sound recordings, branding, and original visual art (including original and collaborative assets inside `public/audio/` and `public/images/`) are **Copyright © 2026 Gabriel Kiev. All Rights Reserved**, with the following specific exceptions:

* **Showcasing Allowed:** You are encouraged and permitted to record, stream, or publish videos or other forms of content showcasing this website, interacting with its features, and playing the music you find or create here. You will not face copyright strikes for showcasing the site's experience.

* **No Plagiarism:** You may not copy, re-upload, or distribute my original music files or compositions under your own name or claim them as your own work.

* **Remixes & Sampling:** If you wish to remix, sample, or incorporate my specific audio files and compositions into your own musical projects, please obtain explicit written permission first by emailing [gabrielkievmusic@gmail.com](mailto:gabrielkievmusic@gmail.com).

### 3. Third-Party Content

Any music tracks by guest artists streamed through the Radio module and all collaborative artwork remain the property of their respective copyright holders and are not covered by the MIT License.