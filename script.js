/**
 * ==========================================================================
 * AURA VISUALIZER - CORE ENGINE (ULTIMATE EDITION)
 * Features: DSP Engine, EQ Combos, Queue System, Keyboard Shortcuts, URL Fetch
 * ==========================================================================
 */

document.addEventListener('DOMContentLoaded', () => {

    const UI = {
        
        loader: document.getElementById('aura-loader'),
        dropZone: document.getElementById('drop-zone'),
        trackTitle: document.getElementById('track-title'),
        trackArtist: document.getElementById('track-artist'),
        
        btnBrowse: document.getElementById('btn-browse'),
        fileInput: document.getElementById('file-upload'),
        
        urlInput: document.getElementById('url-input'),
        btnLoadUrl: document.getElementById('btn-load-url'),
        
        btnPlay: document.getElementById('btn-play'),
        iconPlay: document.getElementById('icon-play-toggle'),
        seekSlider: document.getElementById('seek-slider'),
        seekFill: document.getElementById('seek-fill'),
        timeCurr: document.getElementById('time-curr'),
        timeTot: document.getElementById('time-tot'),
        
        volSlider: document.getElementById('vol-slider'),
        volFill: document.getElementById('vol-fill'),

        btnMuteIcon: document.getElementById('btn-mute-icon'), // <--- INI BARU
        pathMuteIcon: document.getElementById('path-mute-icon'), // <--- INI BARU
        
        eqPreset: document.getElementById('eq-preset'),
        renderEngine: document.getElementById('render-engine'),
        themeSelect: document.getElementById('theme-selector'),
        
        btnShortcuts: document.getElementById('btn-shortcuts'),
        modalShortcuts: document.getElementById('shortcuts-modal'),
        btnCloseModal: document.getElementById('btn-close-modal'),
        
        cvsGlow: document.getElementById('layer-glow'),
        cvsCore: document.getElementById('layer-core'),
        cvsFx: document.getElementById('layer-fx'),

        nowPlayingHUD: document.getElementById('now-playing-hud'),
        npStatus: document.getElementById('np-status'),
        npTitle: document.getElementById('np-title'),

        btnPlaylist: document.getElementById('btn-playlist'),
        sidebarPlaylist: document.getElementById('playlist-sidebar'),
        btnClosePlaylist: document.getElementById('btn-close-playlist'),
        playlistQueue: document.getElementById('playlist-queue'),
        btnClearQueue: document.getElementById('btn-clear-queue'),
        btnAddQueue: document.getElementById('btn-add-queue')
    };

    const State = {
        isPlaying: false,
        startTime: 0,
        pauseTime: 0,
        renderMode: 'spectrum',
        isMuted: false,
        lastVolume: 0.8,
        queue: [], // Item structure: { type: 'local'/'url', data: File/String, name: String }
        currentIndex: -1
    };

    setTimeout(() => {
        UI.loader.classList.add('hidden');
        Graphics.init();
        updateVolumeUI(UI.volSlider.value); 
    }, 1500);

    const Engine = {
        ctx: null, analyser: null, gainNode: null, source: null, buffer: null,
        eqBands: [],

        init() {
            if (this.ctx) return;
            const AudioContext = window.AudioContext || window.webkitAudioContext;
            this.ctx = new AudioContext();
            this.analyser = this.ctx.createAnalyser();
            this.analyser.fftSize = 1024;
            this.analyser.smoothingTimeConstant = 0.85;

            const freqs = [60, 250, 1000, 4000, 12000];
            let prevNode = this.analyser;

            freqs.forEach((freq, i) => {
                let filter = this.ctx.createBiquadFilter();
                if (i === 0) filter.type = "lowshelf";
                else if (i === 4) filter.type = "highshelf";
                else { filter.type = "peaking"; filter.Q.value = 1.2; }
                filter.frequency.value = freq;
                this.eqBands.push(filter);
                prevNode.connect(filter);
                prevNode = filter;
            });

            this.gainNode = this.ctx.createGain();
            this.gainNode.gain.value = UI.volSlider.value;
            prevNode.connect(this.gainNode);
            this.gainNode.connect(this.ctx.destination);
        },

        applyEQCombo(presetName) {
            if (this.eqBands.length === 0) return;
            const combos = {
                'flat':           [0, 0, 0, 0, 0],
                'atmos_custom':   [4, -2, 2, 5, 6],
                'bass_punch':     [8, 4, -1, 0, 2],
                'vocal_clarity':  [-2, -1, 5, 4, 1],
                'treble_sparkle': [-1, -2, 0, 4, 7]
            };
            const targetGains = combos[presetName] || combos['flat'];
            this.eqBands.forEach((band, i) => band.gain.setTargetAtTime(targetGains[i], this.ctx.currentTime, 0.5));
        },

        // HANDLE LOKAL FILES
        enqueueFiles(fileList) {
            let filesAdded = false;
            for(let i=0; i<fileList.length; i++) {
                if(fileList[i].type.startsWith('audio/')) {
                    State.queue.push({
                        type: 'local',
                        data: fileList[i],
                        name: fileList[i].name.replace(/\.[^/.]+$/, "")
                    });
                    filesAdded = true;
                }
            }
            if(filesAdded) this.onQueueUpdated();
        },

        // HANDLE URL LINK
        enqueueURL(url) {
            if(!url) return;
            let fileName = url.substring(url.lastIndexOf('/') + 1).split('?')[0] || "Web Audio Stream";
            
            State.queue.push({
                type: 'url',
                data: url,
                name: fileName
            });
            UI.urlInput.value = ''; 
            this.onQueueUpdated();
        },

        onQueueUpdated() {
            this.init();
            UI.dropZone.classList.add('hidden'); 
            this.renderQueueUI();
            if(!State.isPlaying && State.currentIndex === -1) {
                this.playTrack(0);
            }
        },

        async playTrack(index) {
            if (index < 0 || index >= State.queue.length) return;
            State.currentIndex = index;
            let item = State.queue[index];
            this.renderQueueUI(); 

            if (State.isPlaying) this.pause();
            
            UI.trackTitle.innerText = "Memuat Audio...";
            UI.npTitle.innerText = "Loading...";
            UI.trackArtist.innerText = `Memproses Track ${index + 1}...`;
            UI.btnPlay.disabled = true;

            try {
                let arrayBuffer;

                if (item.type === 'local') {
                    arrayBuffer = await new Promise((resolve, reject) => {
                        const reader = new FileReader();
                        reader.onload = e => resolve(e.target.result);
                        reader.onerror = err => reject(err);
                        reader.readAsArrayBuffer(item.data);
                    });
                } else if (item.type === 'url') {
                    let response = await fetch(item.data);
                    if (!response.ok) throw new Error("Gagal mengunduh audio dari server.");
                    arrayBuffer = await response.arrayBuffer();
                }

                this.ctx.decodeAudioData(arrayBuffer, (buf) => {
                    this.buffer = buf;
                    UI.trackTitle.innerText = item.name;
                    UI.npTitle.innerText = item.name;
                    UI.trackArtist.innerText = item.type === 'url' ? `Online Stream • Track ${index + 1}` : `Local Playback • Track ${index + 1}`;
                    
                    let mins = Math.floor(buf.duration / 60);
                    let secs = Math.floor(buf.duration % 60);
                    UI.timeTot.innerText = `${mins.toString().padStart(2,'0')}:${secs.toString().padStart(2,'0')}`;
                    
                    State.pauseTime = 0;
                    UI.btnPlay.disabled = false;
                    this.play();
                }, (err) => {
                    alert("Gagal mendekode audio. Format file mungkin rusak atau tidak didukung.");
                    this.playNext();
                });

            } catch (error) {
                console.error(error);
                alert("GAGAL MEMUAT LINK! \nIni terjadi karena server asal mengunci file tersebut dengan CORS. \nCobalah masukkan link langsung (Direct Link MP3) atau gunakan file MP3 lokal.");
                this.stopAndReset();
            }
        },

        playNext() {
            if (State.currentIndex < State.queue.length - 1) this.playTrack(State.currentIndex + 1);
            else this.stopAndReset();
        },

        playPrev() {
            if (State.currentIndex > 0) this.playTrack(State.currentIndex - 1);
            else this.seek(0);
        },

        renderQueueUI() {
            UI.playlistQueue.innerHTML = '';
            State.queue.forEach((item, index) => {
                let li = document.createElement('li');
                li.className = `queue-item ${index === State.currentIndex ? 'active' : ''}`;
                li.innerText = `${index + 1}. ${item.type === 'url' ? '🌐 ' : ''}${item.name}`;
                li.onclick = () => this.playTrack(index);
                UI.playlistQueue.appendChild(li);
            });
        },

        stopAndReset() {
            if(State.isPlaying) this.pause();
            
            this.buffer = null; 
            UI.btnPlay.disabled = true;
            State.currentIndex = -1;
            State.pauseTime = 0;
            updateSeekUI(0);
            
            UI.nowPlayingHUD.classList.add('hidden');
            UI.timeCurr.innerText = "00:00";
            UI.timeTot.innerText = "00:00";
            UI.trackTitle.innerText = "Sistem Siap.";
            UI.trackArtist.innerText = "Tarik & Lepaskan File Audio ATAU Paste Link MP3";
            
            UI.dropZone.classList.remove('hidden'); 
            this.renderQueueUI();
        },

        play() {
            if (!this.buffer) return;
            if (this.ctx.state === 'suspended') this.ctx.resume();

            this.source = this.ctx.createBufferSource();
            this.source.buffer = this.buffer;
            this.source.connect(this.analyser);
            
            this.source.start(0, State.pauseTime);
            State.startTime = this.ctx.currentTime - State.pauseTime;
            State.isPlaying = true;
            UI.iconPlay.innerHTML = `<path fill="currentColor" d="M6 19h4V5H6v14zm8-14v14h4V5h-4z"/>`;

            UI.nowPlayingHUD.classList.remove('hidden');
            UI.npStatus.innerText = "NOW PLAYING";
            UI.npStatus.style.color = "var(--accent)";

            this.source.onended = () => {
                if (State.isPlaying) {
                    this.pause();
                    State.pauseTime = 0;
                    updateSeekUI(0);
                    this.playNext(); 
                }
            };
        },

        pause() {
            if (!this.source) return;
            this.source.onended = null; 
            this.source.stop();
            this.source.disconnect();
            State.pauseTime = this.ctx.currentTime - State.startTime;
            State.isPlaying = false;
            UI.iconPlay.innerHTML = `<path fill="currentColor" d="M8 5v14l11-7z"/>`;

            UI.npStatus.innerText = "PAUSED";
            UI.npStatus.style.color = "var(--text-sub)";
        },

        seek(percent) {
            if (!this.buffer) return;
            let time = (percent / 100) * this.buffer.duration;
            time = Math.max(0, Math.min(time, this.buffer.duration)); 
            
            let wasPlaying = State.isPlaying;
            this.pause(); 
            State.pauseTime = time;
            if (wasPlaying) this.play();
        }
    };

    const Graphics = {
        w: 0, h: 0,
        ctxGlow: UI.cvsGlow.getContext('2d'),
        ctxCore: UI.cvsCore.getContext('2d'),
        ctxFx: UI.cvsFx.getContext('2d'),
        particles: [],

        init() {
            this.resize();
            window.addEventListener('resize', () => this.resize());
            this.createParticles();
            this.loop();
        },

        resize() {
            this.w = window.innerWidth; this.h = window.innerHeight;
            [UI.cvsGlow, UI.cvsCore, UI.cvsFx].forEach(c => { c.width = this.w; c.height = this.h; });
        },

        getColor() { return getComputedStyle(document.body).getPropertyValue('--accent').trim(); },

        createParticles() {
            this.particles = [];
            for(let i=0; i<80; i++) {
                this.particles.push({
                    x: Math.random() * this.w, y: Math.random() * this.h,
                    size: Math.random() * 2.5 + 0.5,
                    vx: (Math.random() - 0.5) * 1.5, vy: (Math.random() - 0.5) * 2 - 1,
                    alpha: Math.random() * 0.6 + 0.2
                });
            }
        },

        loop() {
            requestAnimationFrame(() => this.loop());
            this.ctxCore.clearRect(0,0, this.w, this.h);
            this.ctxFx.clearRect(0,0, this.w, this.h);
            this.ctxGlow.fillStyle = 'rgba(0,0,0,0.15)'; 
            this.ctxGlow.fillRect(0,0, this.w, this.h);

            let freqData = new Uint8Array(0); let timeData = new Uint8Array(0);
            let bufLen = 0; let bassSum = 0; let c = this.getColor();

            if (Engine.analyser && State.isPlaying) {
                bufLen = Engine.analyser.frequencyBinCount;
                freqData = new Uint8Array(bufLen); timeData = new Uint8Array(bufLen);
                Engine.analyser.getByteFrequencyData(freqData);
                Engine.analyser.getByteTimeDomainData(timeData);

                for(let i=0; i<15; i++) bassSum += freqData[i];
                let bassAvg = bassSum / 15;

                let cur = Engine.ctx.currentTime - State.startTime;
                updateSeekUI((cur / Engine.buffer.duration) * 100);
                let m = Math.floor(cur/60); let s = Math.floor(cur%60);
                UI.timeCurr.innerText = `${m.toString().padStart(2,'0')}:${s.toString().padStart(2,'0')}`;
                
                this.drawParticles(bassAvg, c);
            } else {
                this.drawParticles(0, c);
            }

            if (bufLen > 0) {
                if (State.renderMode === 'spectrum') this.drawSpectrum(freqData, bufLen, c);
                else if (State.renderMode === 'circular') this.drawCircular(freqData, bufLen, c);
                else if (State.renderMode === 'oscilloscope') this.drawWave(timeData, bufLen, c);
            } else {
                this.drawIdle(c);
            }
        },

        drawParticles(bass, color) {
            this.ctxFx.fillStyle = color;
            this.particles.forEach(p => {
                p.x += p.vx; p.y += p.vy;
                let s = p.size;
                if (bass > 210) { p.y -= (bass/30); s *= 2.5; }
                if (p.y < 0) p.y = this.h; if (p.y > this.h) p.y = 0;
                if (p.x < 0) p.x = this.w; if (p.x > this.w) p.x = 0;
                this.ctxFx.globalAlpha = p.alpha;
                this.ctxFx.beginPath(); this.ctxFx.arc(p.x, p.y, s, 0, Math.PI*2); this.ctxFx.fill();
            });
            this.ctxFx.globalAlpha = 1;
        },

drawSpectrum(data, len, color) {
            // 1. PEMBUNUH BUG: Lewati 4 data pertama (Ultra-low bass) yang selalu nyangkut
            let startBin = 4;
            
            // 2. Potong ujung frekuensi atas yang selalu kosong agar spectrum lebih padat
            let endBin = Math.floor(len * 0.65); 
            let activeLen = endBin - startBin;
            
            // 3. Hitung lebar baris yang pas untuk memenuhi layar
            let barW = (this.w / activeLen); 
            let x = 0;
            
            this.ctxCore.fillStyle = color; 
            this.ctxGlow.fillStyle = color;
            
            for(let i = startBin; i < endBin; i++) {
                // Peredam tinggi (maksimal 55% dari tinggi layar)
                let h = (data[i] / 255) * (this.h * 0.55);
                
                // Filter noise: Jika suaranya sangat kecil, anggap 0 agar terlihat rapi
                if (h < 3) h = 0; 

                // Gambar baris (dikurangi 2 pixel untuk memberikan jarak/gap antar tiang)
                this.ctxCore.fillRect(x, this.h - h, barW - 2, h);
                this.ctxGlow.fillRect(x, this.h - h, barW - 2, h);
                
                x += barW;
            }
        },

        drawCircular(data, len, color) {
            let cx = this.w/2; let cy = this.h/2; let r = Math.min(this.w, this.h)/4;
            this.ctxCore.lineWidth = 3; this.ctxCore.strokeStyle = color;
            for(let i=0; i<len; i+=4) {
                let h = (data[i]/255) * (r * 0.8);
                let rad = (Math.PI*2 / (len/4)) * i;
                let x1 = cx + Math.cos(rad)*r; let y1 = cy + Math.sin(rad)*r;
                let x2 = cx + Math.cos(rad)*(r+h); let y2 = cy + Math.sin(rad)*(r+h);
                this.ctxCore.beginPath(); this.ctxCore.moveTo(x1,y1); this.ctxCore.lineTo(x2,y2); this.ctxCore.stroke();
            }
        },

drawWave(data, len, color) {
            this.ctxCore.lineWidth = 3; /* Ketebalan garis sedikit ditipiskan agar elegan */
            this.ctxCore.strokeStyle = color;
            this.ctxCore.beginPath();
            
            let slice = this.w / len; 
            let x = 0;
            
            // Titik tengah layar persis
            let centerY = this.h / 2; 
            
            // Kita baca semua data tanpa ada yang di-skip (i++) agar gelombang lebih halus
            for(let i=0; i<len; i++) {
                // Angka audio mentah adalah 0 - 255. Titik hening/diam ada di angka 128.
                // Kita kurangi 128 agar mendapat nilai minus (bawah) dan plus (atas)
                let amplitude = (data[i] - 128) / 128.0; 
                
                // PEREDAM KEJUT: amplitude * (this.h * 0.2)
                // Artinya gelombang maksimal hanya akan memakan 20% dari tinggi layar
                let y = centerY + (amplitude * this.h * 0.2); 
                
                if(i === 0) this.ctxCore.moveTo(x, y); 
                else this.ctxCore.lineTo(x, y);
                
                x += slice;
            }
            this.ctxCore.stroke();
        },

        drawIdle(color) {
            this.ctxCore.lineWidth = 1; this.ctxCore.strokeStyle = color;
            this.ctxCore.globalAlpha = 0.3;
            this.ctxCore.beginPath(); this.ctxCore.moveTo(0, this.h/2); this.ctxCore.lineTo(this.w, this.h/2); this.ctxCore.stroke();
            this.ctxCore.globalAlpha = 1;
        }
    };

    function updateVolumeUI(val) {
        UI.volSlider.value = val; UI.volFill.style.width = `${val * 100}%`;
        if (Engine.gainNode) Engine.gainNode.gain.setTargetAtTime(val, Engine.ctx.currentTime, 0.1);
    }
    function updateSeekUI(pct) { UI.seekSlider.value = pct; UI.seekFill.style.width = `${pct}%`; }

    UI.btnPlay.addEventListener('click', () => State.isPlaying ? Engine.pause() : Engine.play());
UI.volSlider.addEventListener('input', (e) => { 
        let val = parseFloat(e.target.value);
        
        // Jika user menggeser slider manual saat sedang mute, otomatis unmute
        if (val > 0 && State.isMuted) {
            State.isMuted = false;
            UI.pathMuteIcon.setAttribute('d', 'M3 9v6h4l5 5V4L7 9H3zm13.5 3c0-1.77-1.02-3.29-2.5-4.03v8.05c1.48-.73 2.5-2.25 2.5-4.02z');
        } else if (val === 0 && !State.isMuted) {
            State.isMuted = true;
            UI.pathMuteIcon.setAttribute('d', 'M16.5 12c0-1.77-1.02-3.29-2.5-4.03v2.21l2.45 2.45c.03-.2.05-.41.05-.63zm2.5 0c0 .94-.2 1.82-.54 2.64l1.51 1.51C20.63 14.91 21 13.5 21 12c0-4.28-2.99-7.86-7-8.77v2.06c2.89.86 5 3.54 5 6.71zM4.27 3L3 4.27 7.73 9H3v6h4l5 5v-6.73l4.25 4.25c-.67.52-1.42.93-2.25 1.18v2.06c1.38-.31 2.63-.95 3.69-1.81L19.73 21 21 19.73l-9-9L4.27 3zM12 4L9.91 6.09 12 8.18V4z');
        }
        
        if (val > 0) State.lastVolume = val; // Simpan memori volume
        updateVolumeUI(val); 
    });
    UI.seekSlider.addEventListener('input', (e) => { if(Engine.buffer) { Engine.seek(parseFloat(e.target.value)); updateSeekUI(e.target.value); } });
    UI.eqPreset.addEventListener('change', (e) => Engine.applyEQCombo(e.target.value));
    UI.renderEngine.addEventListener('change', (e) => State.renderMode = e.target.value);
    UI.themeSelect.addEventListener('change', (e) => document.body.setAttribute('data-theme', e.target.value));
// FUNGSI CERDAS UNTUK TOGGLE MUTE & UBAH IKON
    function toggleMute() {
        State.isMuted = !State.isMuted;
        if (State.isMuted) {
            // Simpan volume terakhir jika belum 0
            if (parseFloat(UI.volSlider.value) > 0) State.lastVolume = parseFloat(UI.volSlider.value);
            updateVolumeUI(0);
            // Ubah ikon jadi Mute (Silang)
            UI.pathMuteIcon.setAttribute('d', 'M16.5 12c0-1.77-1.02-3.29-2.5-4.03v2.21l2.45 2.45c.03-.2.05-.41.05-.63zm2.5 0c0 .94-.2 1.82-.54 2.64l1.51 1.51C20.63 14.91 21 13.5 21 12c0-4.28-2.99-7.86-7-8.77v2.06c2.89.86 5 3.54 5 6.71zM4.27 3L3 4.27 7.73 9H3v6h4l5 5v-6.73l4.25 4.25c-.67.52-1.42.93-2.25 1.18v2.06c1.38-.31 2.63-.95 3.69-1.81L19.73 21 21 19.73l-9-9L4.27 3zM12 4L9.91 6.09 12 8.18V4z');
        } else {
            // Kembalikan ke volume semula
            updateVolumeUI(State.lastVolume || 0.8);
            // Ubah ikon jadi Volume Hidup
            UI.pathMuteIcon.setAttribute('d', 'M3 9v6h4l5 5V4L7 9H3zm13.5 3c0-1.77-1.02-3.29-2.5-4.03v8.05c1.48-.73 2.5-2.25 2.5-4.02z');
        }
    }

    UI.btnMuteIcon.addEventListener('click', toggleMute); // Ikon bisa diklik!
    // UI Input Handlers (Lokal & URL)
    UI.btnBrowse.addEventListener('click', () => UI.fileInput.click());
    UI.fileInput.addEventListener('change', (e) => { 
        if(e.target.files.length > 0) Engine.enqueueFiles(e.target.files); 
        UI.fileInput.value = ''; 
    });
    
    UI.btnLoadUrl.addEventListener('click', () => {
        let url = UI.urlInput.value.trim();
        if(url) Engine.enqueueURL(url);
    });
    UI.urlInput.addEventListener('keypress', (e) => {
        if(e.key === 'Enter') {
            let url = UI.urlInput.value.trim();
            if(url) Engine.enqueueURL(url);
        }
    });
    
    // Drag and Drop
    ['dragenter', 'dragover', 'dragleave', 'drop'].forEach(ev => document.body.addEventListener(ev, e => e.preventDefault()));
    document.body.addEventListener('dragover', () => UI.dropZone.classList.add('drag-active'));
    document.body.addEventListener('dragleave', (e) => { if(!e.relatedTarget) UI.dropZone.classList.remove('drag-active'); });
    document.body.addEventListener('drop', (e) => {
        UI.dropZone.classList.remove('drag-active');
        if(e.dataTransfer.files.length > 0) Engine.enqueueFiles(e.dataTransfer.files);
    });

    // Sidebar Playlist Handlers
    UI.btnPlaylist.addEventListener('click', () => UI.sidebarPlaylist.classList.remove('hidden'));
    UI.btnClosePlaylist.addEventListener('click', () => UI.sidebarPlaylist.classList.add('hidden'));
    UI.btnAddQueue.addEventListener('click', () => UI.fileInput.click());
    UI.btnClearQueue.addEventListener('click', () => {
        State.queue = [];
        Engine.stopAndReset();
    });

    // Modal Shortcuts
    UI.btnShortcuts.addEventListener('click', () => UI.modalShortcuts.classList.remove('hidden'));
    UI.btnCloseModal.addEventListener('click', () => UI.modalShortcuts.classList.add('hidden'));

    // Keyboard Shortcuts
    document.addEventListener('keydown', (e) => {
        if (e.target.tagName === 'INPUT' && e.target.type !== 'range' && e.target.type !== 'file') return;
        switch (e.code) {
            case 'Space': e.preventDefault(); if (!UI.btnPlay.disabled) { State.isPlaying ? Engine.pause() : Engine.play(); } break;
            case 'ArrowRight': e.preventDefault(); if (Engine.buffer) { Engine.seek((((Engine.ctx.currentTime - State.startTime) + 5) / Engine.buffer.duration) * 100); } break;
            case 'ArrowLeft': e.preventDefault(); if (Engine.buffer) { Engine.seek((((Engine.ctx.currentTime - State.startTime) - 5) / Engine.buffer.duration) * 100); } break;
            case 'ArrowUp': e.preventDefault(); State.isMuted = false; State.lastVolume = Math.min(1, State.lastVolume + 0.05); updateVolumeUI(State.lastVolume); break;
            case 'ArrowDown': e.preventDefault(); State.isMuted = false; State.lastVolume = Math.max(0, State.lastVolume - 0.05); updateVolumeUI(State.lastVolume); break;
            case 'KeyM': e.preventDefault(); toggleMute(); break;
            case 'KeyN': e.preventDefault(); Engine.playNext(); break;
            case 'KeyB': e.preventDefault(); Engine.playPrev(); break;
            case 'KeyP': e.preventDefault(); UI.sidebarPlaylist.classList.toggle('hidden'); break;
            case 'Digit1': UI.eqPreset.selectedIndex = 0; Engine.applyEQCombo(UI.eqPreset.value); break;
            case 'Digit2': UI.eqPreset.selectedIndex = 1; Engine.applyEQCombo(UI.eqPreset.value); break;
            case 'Digit3': UI.eqPreset.selectedIndex = 2; Engine.applyEQCombo(UI.eqPreset.value); break;
            case 'Digit4': UI.eqPreset.selectedIndex = 3; Engine.applyEQCombo(UI.eqPreset.value); break;
            case 'Digit5': UI.eqPreset.selectedIndex = 4; Engine.applyEQCombo(UI.eqPreset.value); break;
            case 'KeyQ': UI.renderEngine.selectedIndex = 0; State.renderMode = UI.renderEngine.value; break;
            case 'KeyW': UI.renderEngine.selectedIndex = 1; State.renderMode = UI.renderEngine.value; break;
            case 'KeyE': UI.renderEngine.selectedIndex = 2; State.renderMode = UI.renderEngine.value; break;
            case 'KeyR': UI.renderEngine.selectedIndex = 3; State.renderMode = UI.renderEngine.value; break;
            case 'KeyT': let nextIdx = (UI.themeSelect.selectedIndex + 1) % UI.themeSelect.options.length; UI.themeSelect.selectedIndex = nextIdx; document.body.setAttribute('data-theme', UI.themeSelect.value); break;
            case 'KeyK': e.preventDefault(); UI.modalShortcuts.classList.toggle('hidden'); break;
            case 'Escape': 
                e.preventDefault();
                // Cek status apakah ada panel yang sedang terbuka
                let isShortcutOpen = !UI.modalShortcuts.classList.contains('hidden');
                let isPlaylistOpen = !UI.sidebarPlaylist.classList.contains('hidden');

                if (isShortcutOpen || isPlaylistOpen) {
                    // Jika ada yang terbuka, ESC berfungsi menormalkan/menutup semuanya
                    UI.modalShortcuts.classList.add('hidden');
                    UI.sidebarPlaylist.classList.add('hidden');
                } else {
                    // Jika layar bersih, ESC berfungsi membuka menu Shortcut
                    UI.modalShortcuts.classList.remove('hidden');
                }
                break;
        }
    });
});