/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import { useEffect, useState, useRef, useMemo } from "react";
import L from "leaflet";
import { 
  Activity, 
  AlertTriangle, 
  Volume2, 
  VolumeX, 
  Map as MapIcon, 
  Layers, 
  Radio, 
  RotateCcw, 
  Compass, 
  Clock, 
  TrendingUp, 
  CheckCircle, 
  Info, 
  X, 
  Bell, 
  Play, 
  Square,
  Shield,
  MapPin,
  Flame,
  Waves
} from "lucide-react";
import { BMKGGempa, BMKGResponse, EWSAlert, SimulationPreset, MapStyle } from "./types";

// Leaflet default marker fix
delete (L.Icon.Default.prototype as any)._getIconUrl;
L.Icon.Default.mergeOptions({
  iconUrl: "https://unpkg.com/leaflet@1.9.4/dist/images/marker-icon.png",
  iconRetinaUrl: "https://unpkg.com/leaflet@1.9.4/dist/images/marker-icon-2x.png",
  shadowUrl: "https://unpkg.com/leaflet@1.9.4/dist/images/marker-shadow.png",
});

// Simulation Presets (Megathrust and fault scenarios in Indonesia)
const SIMULATION_PRESETS: SimulationPreset[] = [
  {
    name: "Megathrust Selat Sunda M8.5",
    magnitude: 8.5,
    wilayah: "Pusat gempa berada di Megathrust Selat Sunda, berpotensi TSUNAMI besar di pesisir Banten dan Lampung",
    kedalaman: "10 km",
    lat: -6.75,
    lng: 104.50,
    potensi: "SIAGA TSUNAMI - Segera evakuasi ke tempat yang lebih tinggi!",
    dirasakan: "VI Jakarta, VII Serang, VIII Bandar Lampung, V Bandung, III Semarang"
  },
  {
    name: "Sesar Palu-Koro M7.4",
    magnitude: 7.4,
    wilayah: "Pusat gempa berada di darat sesar Palu-Koro, Donggala, Sulawesi Tengah",
    kedalaman: "12 km",
    lat: -0.89,
    lng: 119.85,
    potensi: "Tidak berpotensi tsunami namun guncangan sangat merusak",
    dirasakan: "VIII Palu, VII Donggala, V Poso, IV Gorontalo, III Mamuju"
  },
  {
    name: "Sesar Aktif Cianjur M5.6",
    magnitude: 5.6,
    wilayah: "Pusat gempa berada di darat 10 km Barat Daya Kabupaten Cianjur, Jawa Barat",
    kedalaman: "10 km",
    lat: -6.84,
    lng: 107.14,
    potensi: "Tidak berpotensi tsunami, guncangan dangkal sangat merusak pemukiman",
    dirasakan: "VI Cianjur, IV Sukabumi, III Bogor, II-III Jakarta, II Depok"
  },
  {
    name: "Gempa Megathrust Banda Sea M7.9",
    magnitude: 7.9,
    wilayah: "Pusat gempa berada di laut dalam Maluku Tenggara Barat (Laut Banda)",
    kedalaman: "115 km",
    lat: -7.25,
    lng: 130.12,
    potensi: "Peringatan Dini Tsunami sempat dikeluarkan - Kerusakan sedang",
    dirasakan: "V Saumlaki, IV Dobo, IV Kei, III Ambon, II Sorong"
  }
];

export default function App() {
  // --- STATE ---
  const [m5Feed, setM5Feed] = useState<BMKGGempa[]>([]);
  const [feltFeed, setFeltFeed] = useState<BMKGGempa[]>([]);
  const [latestQuake, setLatestQuake] = useState<BMKGGempa | null>(null);
  const [loading, setLoading] = useState<boolean>(true);
  const [error, setError] = useState<string | null>(null);
  const [activeTab, setActiveTab] = useState<"m5" | "felt" | "stats">("m5");
  
  // Audio & EWS Siren States
  const [isAudioEnabled, setIsAudioEnabled] = useState<boolean>(false);
  const [volume, setVolume] = useState<number>(0.5);
  const [sirenPreset, setSirenPreset] = useState<"tsunami" | "electronic" | "pulse">("electronic");
  
  // Alert/Warning System States
  const [ewsAlert, setEwsAlert] = useState<EWSAlert | null>(null);
  
  // Custom Simulator States
  const [simMagnitude, setSimMagnitude] = useState<number>(7.2);
  const [simDepth, setSimDepth] = useState<number>(15);
  const [simPotensi, setSimPotensi] = useState<string>("Tidak berpotensi tsunami");
  const [isMapClickSimulationReady, setIsMapClickSimulationReady] = useState<boolean>(false);
  
  // Map Customization States
  const [mapStyle, setMapStyle] = useState<MapStyle>("dark");
  const [selectedGempaId, setSelectedGempaId] = useState<string | null>(null);
  const [showShakemap, setShowShakemap] = useState<boolean>(false);

  // Live wave animation state updated in refs/Leaflet directly for performance
  const [waveProgress, setWaveProgress] = useState<number>(0);

  // --- REFS ---
  const mapContainerRef = useRef<HTMLDivElement>(null);
  const mapRef = useRef<L.Map | null>(null);
  const markersRef = useRef<L.LayerGroup | null>(null);
  const wavesGroupRef = useRef<L.LayerGroup | null>(null);
  const lastFetchedTimeRef = useRef<string | null>(null);
  
  // Web Audio Context & Oscillator References
  const audioCtxRef = useRef<AudioContext | null>(null);
  const oscRef = useRef<OscillatorNode | null>(null);
  const osc2Ref = useRef<OscillatorNode | null>(null);
  const gainNodeRef = useRef<GainNode | null>(null);
  const sirenIntervalRef = useRef<any>(null);

  // --- INITIALIZE MAP ---
  useEffect(() => {
    if (!mapContainerRef.current) return;

    // Center of Indonesia
    const defaultCenter: L.LatLngExpression = [-2.5, 118];
    const defaultZoom = 5;

    const map = L.map(mapContainerRef.current, {
      zoomControl: false,
      attributionControl: true,
      minZoom: 4,
      maxZoom: 12
    }).setView(defaultCenter, defaultZoom);

    mapRef.current = map;

    // Zoom controls at bottom right
    L.control.zoom({ position: "bottomright" }).addTo(map);

    // Group for earthquake markers
    const markersGroup = L.layerGroup().addTo(map);
    markersRef.current = markersGroup;

    // Group for live seismic wave animations
    const wavesGroup = L.layerGroup().addTo(map);
    wavesGroupRef.current = wavesGroup;

    // Handle map clicks for custom epicenter simulation placement
    map.on("click", (e: L.LeafletMouseEvent) => {
      // If we are ready to simulate by click
      if (isMapClickSimulationReady) {
        triggerCustomSimulation(e.latlng.lat, e.latlng.lng);
        setIsMapClickSimulationReady(false);
      }
    });

    // Clean up
    return () => {
      map.remove();
      mapRef.current = null;
    };
  }, [isMapClickSimulationReady]);

  // --- TILE LAYER UPDATER ---
  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;

    // Remove existing tile layers
    map.eachLayer((layer) => {
      if (layer instanceof L.TileLayer) {
        map.removeLayer(layer);
      }
    });

    let url = "";
    let attribution = "";

    switch (mapStyle) {
      case "dark":
        url = "https://{s}.basemaps.cartocdn.com/dark_all/{z}/{x}/{y}{r}.png";
        attribution = '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors &copy; <a href="https://carto.com/attributions">CARTO</a>';
        break;
      case "streets":
        url = "https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png";
        attribution = '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors';
        break;
      case "satellite":
        url = "https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}";
        attribution = "Tiles &copy; Esri &mdash; Source: Esri, i-cubed, USDA, USGS, AEX, GeoEye, Getmapping, Aerogrid, IGN, IGP, UPR-EGP, and the GIS User Community";
        break;
    }

    L.tileLayer(url, { attribution }).addTo(map);
  }, [mapStyle]);

  // --- AUDIO CONTROLLER LOGIC ---
  const initAudio = () => {
    if (!audioCtxRef.current) {
      audioCtxRef.current = new (window.AudioContext || (window as any).webkitAudioContext)();
    }
    
    // Resume context if suspended (browser security autoplays)
    if (audioCtxRef.current.state === "suspended") {
      audioCtxRef.current.resume();
    }

    if (isAudioEnabled) {
      // Mute/Disable
      stopSirenOscillators();
      setIsAudioEnabled(false);
    } else {
      // Enable and play confirmation chime
      setIsAudioEnabled(true);
      playTestChime();
    }
  };

  const playTestChime = () => {
    const ctx = audioCtxRef.current;
    if (!ctx) return;

    const testGain = ctx.createGain();
    testGain.gain.setValueAtTime(0, ctx.currentTime);
    testGain.gain.linearRampToValueAtTime(volume * 0.3, ctx.currentTime + 0.1);
    testGain.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + 1.2);
    testGain.connect(ctx.destination);

    // Play melodic upward chime (Major Arpeggio)
    const freqs = [523.25, 659.25, 783.99, 1046.50]; // C5, E5, G5, C6
    freqs.forEach((f, i) => {
      const osc = ctx.createOscillator();
      osc.type = "sine";
      osc.frequency.setValueAtTime(f, ctx.currentTime + i * 0.12);
      osc.connect(testGain);
      osc.start(ctx.currentTime + i * 0.12);
      osc.stop(ctx.currentTime + 1.2);
    });
  };

  const stopSirenOscillators = () => {
    if (sirenIntervalRef.current) {
      clearInterval(sirenIntervalRef.current);
      sirenIntervalRef.current = null;
    }
    if (oscRef.current) {
      try { oscRef.current.stop(); } catch (e) {}
      oscRef.current = null;
    }
    if (osc2Ref.current) {
      try { osc2Ref.current.stop(); } catch (e) {}
      osc2Ref.current = null;
    }
    if (gainNodeRef.current) {
      gainNodeRef.current.disconnect();
      gainNodeRef.current = null;
    }
  };

  // Trigger Audio Sirens
  const startSiren = (preset: "tsunami" | "electronic" | "pulse") => {
    const ctx = audioCtxRef.current;
    if (!isAudioEnabled || !ctx) return;

    // Stop any running alarm sirens first
    stopSirenOscillators();

    // Create main master gain
    const masterGain = ctx.createGain();
    masterGain.gain.setValueAtTime(volume * 0.4, ctx.currentTime);
    masterGain.connect(ctx.destination);
    gainNodeRef.current = masterGain;

    if (preset === "tsunami") {
      // Tsunami Warning - Alternate high/low heavy horns
      let isHigh = true;
      const playTone = () => {
        if (!gainNodeRef.current) return;
        
        // Stop current oscillators
        if (oscRef.current) {
          try { oscRef.current.stop(); } catch (e) {}
        }
        if (osc2Ref.current) {
          try { osc2Ref.current.stop(); } catch (e) {}
        }

        const osc1 = ctx.createOscillator();
        const osc2 = ctx.createOscillator();

        // Thick sawtooth + square wave combination for realistic warning horn
        osc1.type = "sawtooth";
        osc2.type = "square";

        const baseFreq = isHigh ? 440 : 340; // Alternates between 440Hz and 340Hz
        osc1.frequency.setValueAtTime(baseFreq, ctx.currentTime);
        osc2.frequency.setValueAtTime(baseFreq * 1.005, ctx.currentTime); // Slight detune for thick chorus

        osc1.connect(masterGain);
        osc2.connect(masterGain);

        osc1.start();
        osc2.start();

        oscRef.current = osc1;
        osc2Ref.current = osc2;

        isHigh = !isHigh;
      };

      playTone();
      sirenIntervalRef.current = setInterval(playTone, 800); // Toggles tone every 800ms

    } else if (preset === "electronic") {
      // Electronic Siren Sweep - Repeating downward sweeps
      const sweepDuration = 1.8;
      const runSweep = () => {
        if (!gainNodeRef.current) return;

        if (oscRef.current) {
          try { oscRef.current.stop(); } catch (e) {}
        }

        const osc = ctx.createOscillator();
        osc.type = "sawtooth";
        
        // Sweep from 650Hz down to 280Hz
        osc.frequency.setValueAtTime(650, ctx.currentTime);
        osc.frequency.linearRampToValueAtTime(280, ctx.currentTime + sweepDuration - 0.1);

        osc.connect(masterGain);
        osc.start();
        oscRef.current = osc;
      };

      runSweep();
      sirenIntervalRef.current = setInterval(runSweep, sweepDuration * 1000);

    } else if (preset === "pulse") {
      // Fast warning beeps
      const playBeep = () => {
        if (!gainNodeRef.current) return;

        const osc = ctx.createOscillator();
        const beepGain = ctx.createGain();

        osc.type = "sine";
        osc.frequency.setValueAtTime(580, ctx.currentTime);

        beepGain.gain.setValueAtTime(0, ctx.currentTime);
        beepGain.gain.linearRampToValueAtTime(1.0, ctx.currentTime + 0.05);
        beepGain.gain.setValueAtTime(1.0, ctx.currentTime + 0.15);
        beepGain.gain.linearRampToValueAtTime(0.001, ctx.currentTime + 0.25);

        osc.connect(beepGain);
        beepGain.connect(masterGain);

        osc.start();
        osc.stop(ctx.currentTime + 0.3);
      };

      playBeep();
      sirenIntervalRef.current = setInterval(playBeep, 400); // Beeps every 400ms
    }
  };

  // Adjust volume on the fly
  useEffect(() => {
    if (gainNodeRef.current && audioCtxRef.current) {
      gainNodeRef.current.gain.setValueAtTime(volume * 0.4, audioCtxRef.current.currentTime);
    }
  }, [volume]);

  // Turn off siren when audio is disabled or EWS warning is dismissed
  useEffect(() => {
    if (!isAudioEnabled) {
      stopSirenOscillators();
    }
  }, [isAudioEnabled]);

  // --- FETCH BMKG DATA ---
  const fetchBMKGData = async () => {
    try {
      setLoading(true);
      setError(null);

      // Fetch Latest Significant Quake
      const resAuto = await fetch("/api/bmkg/autogempa");
      if (!resAuto.ok) throw new Error("Gagal mengambil data gempa terkini dari proxy server.");
      const dataAuto: BMKGResponse = await resAuto.json();
      
      // Parse newest significant earthquake
      const autoQuake = Array.isArray(dataAuto.Infogempa.gempa) 
        ? dataAuto.Infogempa.gempa[0] 
        : dataAuto.Infogempa.gempa;

      setLatestQuake(autoQuake);

      // Fetch 15 M5.0+ Quakes
      const resTerkini = await fetch("/api/bmkg/gempaterkini");
      if (resTerkini.ok) {
        const dataTerkini: BMKGResponse = await resTerkini.json();
        const listM5 = Array.isArray(dataTerkini.Infogempa.gempa) 
          ? dataTerkini.Infogempa.gempa 
          : [dataTerkini.Infogempa.gempa];
        setM5Feed(listM5);
      }

      // Fetch Felt Quakes Feed
      const resDirasakan = await fetch("/api/bmkg/gempadirasakan");
      if (resDirasakan.ok) {
        const dataDirasakan: BMKGResponse = await resDirasakan.json();
        const listFelt = Array.isArray(dataDirasakan.Infogempa.gempa) 
          ? dataDirasakan.Infogempa.gempa 
          : [dataDirasakan.Infogempa.gempa];
        setFeltFeed(listFelt);
      }

      // Live Trigger logic for real earthquakes
      const currentQuakeTime = autoQuake.DateTime;
      if (lastFetchedTimeRef.current && lastFetchedTimeRef.current !== currentQuakeTime) {
        // A genuine new earthquake was detected!
        triggerRealQuakeEWS(autoQuake);
      }
      lastFetchedTimeRef.current = currentQuakeTime;

      setLoading(false);
    } catch (err: any) {
      console.error(err);
      setError("Gagal memuat data BMKG. Menampilkan data fallback...");
      setLoading(false);
    }
  };

  // Initial Fetch & Cron job simulation
  useEffect(() => {
    fetchBMKGData();

    // Poll BMKG every 30 seconds for new earthquakes
    const interval = setInterval(() => {
      fetchBMKGData();
    }, 30000);

    return () => clearInterval(interval);
  }, []);

  // --- MAP PIN PLOTTING LOGIC ---
  useEffect(() => {
    const map = mapRef.current;
    const markersGroup = markersRef.current;
    if (!map || !markersGroup) return;

    markersGroup.clearLayers();

    // Helper to get marker color based on Magnitude
    const getMagColor = (mStr: string) => {
      const m = parseFloat(mStr);
      if (m >= 7.0) return "#ef4444"; // Intense Red
      if (m >= 6.0) return "#f97316"; // Bright Orange
      if (m >= 5.0) return "#eab308"; // Amber
      return "#3b82f6"; // Soft Blue
    };

    // Plot M5.0+ Feed
    m5Feed.forEach((g) => {
      const { lat, lng } = parseCoordinates(g.Lintang, g.Bujur);
      if (lat === 0 && lng === 0) return;

      const color = getMagColor(g.Magnitude);
      const isLatest = latestQuake && g.DateTime === latestQuake.DateTime;
      
      const marker = L.circleMarker([lat, lng], {
        radius: 8 + (parseFloat(g.Magnitude) * 1.8),
        color: color,
        fillColor: color,
        fillOpacity: isLatest ? 0.8 : 0.45,
        weight: isLatest ? 3 : 1.5,
        className: isLatest ? "latest-quake-marker" : ""
      });

      const popupContent = `
        <div class="p-1 max-w-xs font-sans text-white">
          <div class="flex items-center gap-2 mb-1">
            <span class="px-2 py-0.5 text-xs font-bold rounded-md bg-red-600 text-white">M ${g.Magnitude}</span>
            <span class="text-xs text-gray-400 font-mono">${g.Jam}</span>
          </div>
          <p class="font-bold text-sm text-gray-100">${g.Wilayah}</p>
          <div class="mt-2 pt-2 border-t border-gray-800 text-xs text-gray-300 space-y-1">
            <div>💥 <span class="text-gray-400 font-mono">Kedalaman:</span> ${g.Kedalaman}</div>
            <div>📍 <span class="text-gray-400 font-mono">Koordinat:</span> ${g.Lintang}, ${g.Bujur}</div>
            <div>📢 <span class="text-gray-400 font-mono">Potensi:</span> ${g.Potensi || "Tidak berpotensi tsunami"}</div>
          </div>
          <button 
            id="focus-btn-${g.DateTime.replace(/[^a-zA-Z0-9]/g, "")}" 
            class="mt-3 w-full px-2 py-1 bg-red-950/50 hover:bg-red-900 border border-red-800 rounded text-xs text-red-200 font-semibold transition"
          >
            Fokus Episentrum
          </button>
        </div>
      `;

      marker.bindPopup(popupContent);
      
      // Focus button listener inside popup
      marker.on("popupopen", () => {
        const btnId = `focus-btn-${g.DateTime.replace(/[^a-zA-Z0-9]/g, "")}`;
        const btn = document.getElementById(btnId);
        if (btn) {
          btn.addEventListener("click", () => {
            map.flyTo([lat, lng], 8, { duration: 1.5 });
          });
        }
      });

      markersGroup.addLayer(marker);
    });

    // Plot Felt Feed (using small teal circles to differentiate)
    feltFeed.forEach((g) => {
      // Check if it's already in M5 list to avoid overlaps
      const isOverlapped = m5Feed.some(m => m.DateTime === g.DateTime);
      if (isOverlapped) return;

      const { lat, lng } = parseCoordinates(g.Lintang, g.Bujur);
      if (lat === 0 && lng === 0) return;

      const marker = L.circleMarker([lat, lng], {
        radius: 6 + (parseFloat(g.Magnitude) * 1.5),
        color: "#14b8a6", // Teal
        fillColor: "#14b8a6",
        fillOpacity: 0.5,
        weight: 1
      });

      const popupContent = `
        <div class="p-1 max-w-xs font-sans text-white">
          <div class="flex items-center gap-2 mb-1">
            <span class="px-2 py-0.5 text-xs font-bold rounded-md bg-teal-600 text-white">M ${g.Magnitude}</span>
            <span class="text-xs text-gray-400 font-mono">${g.Jam}</span>
          </div>
          <p class="font-bold text-sm text-gray-100">${g.Wilayah}</p>
          <div class="mt-2 pt-2 border-t border-gray-800 text-xs text-gray-300 space-y-1">
            <div>📣 <span class="text-gray-400 font-mono">Dirasakan:</span> ${g.Dirasakan}</div>
            <div>💥 <span class="text-gray-400 font-mono">Kedalaman:</span> ${g.Kedalaman}</div>
            <div>📍 <span class="text-gray-400 font-mono">Koordinat:</span> ${g.Lintang}, ${g.Bujur}</div>
          </div>
        </div>
      `;

      marker.bindPopup(popupContent);
      markersGroup.addLayer(marker);
    });

  }, [m5Feed, feltFeed, latestQuake]);

  // --- EXPANDING SEISMIC WAVE EFFECT ---
  useEffect(() => {
    const map = mapRef.current;
    const wavesGroup = wavesGroupRef.current;
    if (!map || !wavesGroup || !ewsAlert) {
      if (wavesGroup) wavesGroup.clearLayers();
      return;
    }

    // Clear previous waves
    wavesGroup.clearLayers();

    const center: L.LatLngExpression = [ewsAlert.koordinat.lat, ewsAlert.koordinat.lng];

    // Fly camera directly to epicenter when EWS triggers
    map.flyTo(center, 7, { duration: 2 });

    // Draw static epicenter marker
    const epicenterMarker = L.circleMarker(center, {
      radius: 12,
      color: "#ef4444",
      fillColor: "#ffffff",
      fillOpacity: 0.9,
      weight: 3
    }).addTo(wavesGroup);

    epicenterMarker.bindTooltip(`🚨 <b>EPISENTRUM GEMPA:</b> ${ewsAlert.wilayah}`, {
      permanent: true,
      direction: "top",
      className: "bg-red-950/90 text-white border border-red-500 rounded p-1 text-xs font-semibold"
    });

    let waveFrameId: any;
    let waveRadius = 0; // in meters
    const maxRadius = ewsAlert.magnitude * 100000; // Radius up to 500km to 900km based on magnitude
    const velocity = 8000; // speed of primary seismic wave (meters per frame/interval)

    const animateWaves = () => {
      wavesGroup.clearLayers();
      
      // Re-add epicenter and pulsing core
      epicenterMarker.addTo(wavesGroup);

      // Increment radius
      waveRadius += velocity;
      if (waveRadius > maxRadius) {
        waveRadius = 0; // Loop ripple
      }

      // Draw P-Wave (Primary compression wave - Fast, weaker)
      L.circle(center, {
        radius: waveRadius,
        color: "#3b82f6",
        fillColor: "#3b82f6",
        fillOpacity: 0.05,
        weight: 1.5,
        dashArray: "5, 10"
      }).addTo(wavesGroup);

      // Draw S-Wave (Secondary shear wave - Slower, highly destructive!)
      const sWaveRadius = waveRadius * 0.6; // ~60% speed of P-wave
      L.circle(center, {
        radius: sWaveRadius,
        color: "#ef4444",
        fillColor: "#ef4444",
        fillOpacity: Math.max(0, 0.25 - (sWaveRadius / maxRadius) * 0.25),
        weight: 3
      }).addTo(wavesGroup);

      // Simple wave propagation ring labels
      setWaveProgress(Math.min(100, Math.floor((waveRadius / maxRadius) * 100)));

      waveFrameId = requestAnimationFrame(animateWaves);
    };

    animateWaves();

    return () => {
      cancelAnimationFrame(waveFrameId);
    };
  }, [ewsAlert]);

  // Parse custom coordinate strings helper
  const parseCoordinates = (lintang: string, bujur: string) => {
    const parseSingle = (str: string, isLat: boolean) => {
      if (!str) return 0;
      const cleanStr = str.replace(/[^\d.-]/g, "");
      const num = parseFloat(cleanStr);
      if (isNaN(num)) return 0;
      if (isLat) {
        return (str.includes("LS") || str.includes("SB")) ? -num : num;
      } else {
        return (str.includes("BB")) ? -num : num;
      }
    };
    return {
      lat: parseSingle(lintang, true),
      lng: parseSingle(bujur, false)
    };
  };

  // --- ALARM TRIGGER FLOWS ---
  const triggerRealQuakeEWS = (quake: BMKGGempa) => {
    const { lat, lng } = parseCoordinates(quake.Lintang, quake.Bujur);
    const mag = parseFloat(quake.Magnitude);
    
    // Auto adapt alarm tone based on Tsunami potential
    const hasTsunami = quake.Potensi?.toLowerCase().includes("tsunami") || false;
    const selectedSiren = hasTsunami ? "tsunami" : (mag >= 6.0 ? "electronic" : "pulse");
    setSirenPreset(selectedSiren);

    setEwsAlert({
      active: true,
      magnitude: mag,
      wilayah: quake.Wilayah,
      tanggal: quake.Tanggal,
      jam: quake.Jam,
      kedalaman: quake.Kedalaman,
      koordinat: { lat, lng },
      potensi: quake.Potensi,
      dirasakan: quake.Dirasakan,
      isSimulation: false
    });

    // Play sirens automatically if enabled
    if (isAudioEnabled) {
      startSiren(selectedSiren);
    }
  };

  const triggerPresetSimulation = (preset: SimulationPreset) => {
    const hasTsunami = preset.potensi.toLowerCase().includes("tsunami");
    const selectedSiren = hasTsunami ? "tsunami" : (preset.magnitude >= 6.5 ? "electronic" : "pulse");
    setSirenPreset(selectedSiren);

    setEwsAlert({
      active: true,
      magnitude: preset.magnitude,
      wilayah: preset.wilayah,
      tanggal: "HARI INI (SIMULASI)",
      jam: "SEKARANG",
      kedalaman: preset.kedalaman,
      koordinat: { lat: preset.lat, lng: preset.lng },
      potensi: preset.potensi,
      dirasakan: preset.dirasakan,
      isSimulation: true
    });

    if (isAudioEnabled) {
      startSiren(selectedSiren);
    }
  };

  const triggerCustomSimulation = (lat: number, lng: number) => {
    // Generate a beautiful name for clicked coordinates
    const roundedLat = lat.toFixed(2);
    const roundedLng = lng.toFixed(2);
    const wilayah = `Guncangan Lokal di Titik Koordinat: ${roundedLat} Lintang, ${roundedLng} Bujur`;

    const hasTsunami = simPotensi.toLowerCase().includes("ya") || simPotensi.toLowerCase().includes("tsunami");
    const selectedSiren = hasTsunami ? "tsunami" : (simMagnitude >= 6.5 ? "electronic" : "pulse");
    setSirenPreset(selectedSiren);

    setEwsAlert({
      active: true,
      magnitude: simMagnitude,
      wilayah: wilayah,
      tanggal: "HARI INI (SIMULASI)",
      jam: "SEKARANG",
      kedalaman: `${simDepth} km`,
      koordinat: { lat, lng },
      potensi: hasTsunami ? "SIAGA TSUNAMI - Evakuasi Segera!" : "Tidak berpotensi tsunami",
      isSimulation: true
    });

    if (isAudioEnabled) {
      startSiren(selectedSiren);
    }
  };

  const dismissAlert = () => {
    setEwsAlert(null);
    stopSirenOscillators();
  };

  // Focus Map on a specific location manually
  const focusOnCoordinates = (latStr: string, lngStr: string, dateTime: string) => {
    const { lat, lng } = parseCoordinates(latStr, lngStr);
    if (lat === 0 && lng === 0) return;
    
    setSelectedGempaId(dateTime);
    const map = mapRef.current;
    if (map) {
      map.flyTo([lat, lng], 8, { duration: 1.5 });
    }
  };

  // --- STATS ENGINE ---
  const stats = useMemo(() => {
    if (m5Feed.length === 0) return { avgMag: 0, deepest: 0, shallowQuakesCount: 0, warningCount: 0 };
    
    let totalMag = 0;
    let maxDepth = 0;
    let shallowCount = 0;
    let warnings = 0;

    m5Feed.forEach(g => {
      totalMag += parseFloat(g.Magnitude);
      const depthVal = parseInt(g.Kedalaman.replace(/[^\d]/g, "")) || 0;
      if (depthVal > maxDepth) maxDepth = depthVal;
      if (depthVal <= 50) shallowCount++;
      if (g.Potensi?.toLowerCase().includes("tsunami")) warnings++;
    });

    return {
      avgMag: (totalMag / m5Feed.length).toFixed(1),
      deepest: maxDepth,
      shallowQuakesCount: shallowCount,
      warningCount: warnings
    };
  }, [m5Feed]);

  return (
    <div className="flex flex-col h-screen w-screen bg-[#090d16] text-[#f3f4f6] font-sans overflow-hidden">
      
      {/* HEADER BAR */}
      <header className="flex flex-wrap items-center justify-between px-6 py-4 bg-[#0d1321] border-b border-red-500/20 z-10 gap-4">
        <div className="flex items-center gap-3">
          <div className="relative flex items-center justify-center">
            {/* Pulsing EWS status ring */}
            <div className={`absolute w-5 h-5 rounded-full ${ewsAlert ? "bg-red-500 animate-ping" : "bg-emerald-500/30 animate-pulse"}`}></div>
            <div className={`w-3.5 h-3.5 rounded-full border border-black ${ewsAlert ? "bg-red-500" : "bg-emerald-500"}`}></div>
          </div>
          <div>
            <h1 className="text-lg font-bold font-display tracking-tight text-white flex items-center gap-2">
              INDONESIA GEMPA EWS
              <span className="text-[10px] py-0.5 px-1.5 rounded bg-red-950 text-red-400 border border-red-800 font-mono font-normal">
                BMKG API LIVE
              </span>
            </h1>
            <p className="text-xs text-gray-400">Earthquake Early Warning System & Sirene Real-time</p>
          </div>
        </div>

        {/* MASTER AUDIO CONTROLS */}
        <div className="flex items-center gap-4 bg-[#141b2e] px-4 py-2 rounded-xl border border-white/5 shadow-inner">
          <button 
            onClick={initAudio}
            id="audioBtn"
            className={`flex items-center gap-2 py-1.5 px-4 rounded-lg font-semibold text-xs transition duration-200 cursor-pointer ${
              isAudioEnabled 
                ? "bg-red-950/80 text-red-300 border border-red-800 animate-pulse hover:bg-red-900" 
                : "bg-emerald-600 hover:bg-emerald-500 text-white"
            }`}
          >
            {isAudioEnabled ? (
              <>
                <Radio className="w-4 h-4 text-red-400" />
                🚨 SIRINE EWS AKTIF
              </>
            ) : (
              <>
                <Volume2 className="w-4 h-4" />
                🔊 AKTIFKAN AUDIO SIRINE
              </>
            )}
          </button>

          {isAudioEnabled && (
            <div className="flex items-center gap-2 transition-all">
              <span className="text-gray-400"><VolumeX className="w-3.5 h-3.5" /></span>
              <input 
                type="range" 
                min="0" 
                max="1" 
                step="0.05"
                value={volume}
                onChange={(e) => setVolume(parseFloat(e.target.value))}
                className="w-20 h-1 bg-gray-700 rounded-lg appearance-none cursor-pointer accent-red-500"
              />
              <span className="text-white"><Volume2 className="w-3.5 h-3.5" /></span>
              <span className="text-[10px] font-mono text-gray-400">{Math.round(volume * 100)}%</span>
            </div>
          )}
        </div>
      </header>

      {/* EMERGENCY FULL-SCREEN RED BEZEL FLASHING ON ALERT */}
      {ewsAlert && (
        <div className="absolute inset-0 pointer-events-none border-4 md:border-8 border-red-600/50 animate-pulse z-40"></div>
      )}

      {/* CORE FRAMEWORK GRID */}
      <main className="flex flex-1 flex-col md:flex-row min-h-0 relative">
        
        {/* LEFT CONTROL / INCIDENT FEED PANEL */}
        <section className="w-full md:w-[380px] flex flex-col border-r border-white/5 bg-[#0b0f19] overflow-y-auto max-h-[40vh] md:max-h-none z-10 shrink-0">
          
          {/* CRITICAL REAL-TIME ALARM HUB */}
          {ewsAlert ? (
            <div className="p-4 bg-red-950/90 border-b border-red-800/60 animate-flash-red relative overflow-hidden">
              <div className="absolute -right-4 -top-4 opacity-10">
                <Waves className="w-32 h-32 text-white animate-spin" />
              </div>
              <div className="flex items-start gap-3">
                <div className="p-2.5 rounded-lg bg-red-800 text-white animate-bounce shrink-0 mt-1">
                  <AlertTriangle className="w-6 h-6" />
                </div>
                <div className="flex-1 min-w-0">
                  <div className="flex items-center justify-between">
                    <span className="text-[11px] font-bold uppercase tracking-wider text-red-400 font-mono">
                      {ewsAlert.isSimulation ? "⚠️ SIMULASI SIAGA EWS" : "🚨 EMERGENCY REAL-TIME ALERT"}
                    </span>
                    <button 
                      onClick={dismissAlert}
                      className="p-1 text-red-400 hover:text-white hover:bg-red-900/50 rounded-full cursor-pointer"
                    >
                      <X className="w-4 h-4" />
                    </button>
                  </div>
                  <h3 className="text-2xl font-black text-white font-display mt-1">
                    M {ewsAlert.magnitude}
                  </h3>
                  <p className="text-sm font-semibold text-white mt-1 leading-relaxed">
                    {ewsAlert.wilayah}
                  </p>
                  
                  <div className="mt-3 grid grid-cols-2 gap-2 text-xs text-red-200 bg-black/40 p-2.5 rounded-lg border border-red-800/40">
                    <div>
                      <span className="block text-[9px] text-red-400 font-mono font-semibold uppercase">Kedalaman:</span>
                      <strong className="text-white">{ewsAlert.kedalaman}</strong>
                    </div>
                    <div>
                      <span className="block text-[9px] text-red-400 font-mono font-semibold uppercase">Potensi Tsunami:</span>
                      <strong className={`font-bold ${ewsAlert.potensi?.toLowerCase().includes("tidak") ? "text-emerald-400" : "text-yellow-400 animate-pulse"}`}>
                        {ewsAlert.potensi || "Tidak Berpotensi"}
                      </strong>
                    </div>
                  </div>

                  <div className="mt-3 flex items-center gap-2">
                    <button 
                      onClick={dismissAlert}
                      className="flex-1 py-1.5 bg-red-700 hover:bg-red-600 active:bg-red-800 text-white text-xs font-bold rounded-lg transition border border-red-500 cursor-pointer shadow-md text-center"
                    >
                      MATIKAN SIRINE ALARM
                    </button>
                    {isAudioEnabled && (
                      <div className="flex gap-1.5">
                        <button 
                          onClick={() => startSiren("tsunami")}
                          className={`px-2 py-1 text-[10px] font-bold rounded cursor-pointer ${sirenPreset === "tsunami" ? "bg-red-500 text-white" : "bg-red-900/40 text-red-300 hover:bg-red-900/60"}`}
                          title="Tsunami Alternating Tone"
                        >
                          Tsunami
                        </button>
                        <button 
                          onClick={() => startSiren("electronic")}
                          className={`px-2 py-1 text-[10px] font-bold rounded cursor-pointer ${sirenPreset === "electronic" ? "bg-red-500 text-white" : "bg-red-900/40 text-red-300 hover:bg-red-900/60"}`}
                          title="Electronic Swoop"
                        >
                          Sapu
                        </button>
                      </div>
                    )}
                  </div>
                </div>
              </div>
            </div>
          ) : (
            <div className="p-4 bg-[#10b981]/5 border-b border-[#10b981]/15 text-center text-xs py-3 text-emerald-400 font-mono flex items-center justify-center gap-2">
              <CheckCircle className="w-4 h-4 text-emerald-400 animate-pulse" />
              STATUS: SEMUA SISTEM SIAGA DAN AMAN
            </div>
          )}

          {/* LATEST SIGNIFICANT EARTHQUAKE (BMKG TERKINI) */}
          <div className="p-4 border-b border-white/5 bg-[#0e1322]">
            <div className="flex items-center justify-between mb-3">
              <h3 className="text-xs font-bold uppercase tracking-widest text-gray-400 flex items-center gap-1.5">
                <Radio className="w-3.5 h-3.5 text-red-500 animate-pulse" />
                Gempa Terkini Utama
              </h3>
              <span className="text-[10px] text-gray-400 font-mono bg-black/30 px-2 py-0.5 rounded border border-white/5">
                BMKG M5.0+
              </span>
            </div>

            {latestQuake ? (
              <div className="space-y-3">
                <div className="flex items-center gap-4 bg-gradient-to-br from-[#1c121e] to-[#121626] p-3 rounded-xl border border-red-500/10">
                  <div className="flex flex-col items-center justify-center w-16 h-16 rounded-xl bg-red-950 border-2 border-red-800 shrink-0 text-center shadow-lg">
                    <span className="text-[10px] text-red-400 font-bold uppercase font-mono tracking-tighter leading-none mb-1">MAG</span>
                    <span className="text-2xl font-black text-red-500 leading-none">
                      {latestQuake.Magnitude}
                    </span>
                  </div>

                  <div className="flex-1 min-w-0">
                    <h4 className="font-bold text-sm text-white line-clamp-2 leading-snug">
                      {latestQuake.Wilayah}
                    </h4>
                    <span className="inline-flex items-center gap-1 mt-1 text-[11px] font-mono text-gray-400">
                      <Clock className="w-3 h-3 text-gray-500" />
                      {latestQuake.Tanggal} | {latestQuake.Jam}
                    </span>
                  </div>
                </div>

                <div className="grid grid-cols-2 gap-2 text-xs bg-black/20 p-3 rounded-lg border border-white/5">
                  <div className="space-y-1">
                    <span className="text-gray-500 block text-[10px] uppercase font-mono">Kedalaman</span>
                    <strong className="text-gray-200">{latestQuake.Kedalaman}</strong>
                  </div>
                  <div className="space-y-1">
                    <span className="text-gray-500 block text-[10px] uppercase font-mono">Episentrum</span>
                    <strong className="text-gray-200">{latestQuake.Lintang}, {latestQuake.Bujur}</strong>
                  </div>
                  <div className="space-y-1 col-span-2 pt-1 border-t border-white/5">
                    <span className="text-gray-500 block text-[10px] uppercase font-mono">Potensi / Dampak</span>
                    <strong className={`text-xs ${latestQuake.Potensi?.toLowerCase().includes("tidak") ? "text-emerald-400 font-normal" : "text-yellow-400 font-bold animate-pulse"}`}>
                      {latestQuake.Potensi || "Dalam Analisis"}
                    </strong>
                  </div>
                  {latestQuake.Dirasakan && (
                    <div className="space-y-1 col-span-2 pt-1 border-t border-white/5">
                      <span className="text-gray-500 block text-[10px] uppercase font-mono">Dirasakan (MMI)</span>
                      <p className="text-xs text-gray-300 font-semibold">{latestQuake.Dirasakan}</p>
                    </div>
                  )}
                </div>

                <div className="flex gap-2">
                  <button 
                    onClick={() => focusOnCoordinates(latestQuake.Lintang, latestQuake.Bujur, latestQuake.DateTime)}
                    className="flex-1 py-2 bg-[#1b233a] hover:bg-[#25304f] active:bg-[#161c2e] border border-white/10 rounded-lg text-xs font-semibold text-white transition flex items-center justify-center gap-1.5 cursor-pointer"
                  >
                    <MapIcon className="w-3.5 h-3.5" />
                    Pusatkan Peta
                  </button>

                  {latestQuake.Shakemap && (
                    <button 
                      onClick={() => setShowShakemap(!showShakemap)}
                      className={`px-3 py-2 border rounded-lg text-xs font-semibold transition cursor-pointer ${showShakemap ? "bg-red-900 border-red-700 text-white" : "bg-[#1b233a] border-white/10 text-gray-300 hover:bg-[#25304f]"}`}
                      title="Lihat Peta Guncangan Shakemap BMKG"
                    >
                      🖼️ Shakemap
                    </button>
                  )}
                </div>

                {/* EXPANDABLE SHAKEMAP GRAPHIC */}
                {showShakemap && latestQuake.Shakemap && (
                  <div className="p-2.5 bg-black/60 rounded-xl border border-red-500/20 space-y-2">
                    <div className="flex items-center justify-between text-xs">
                      <span className="font-semibold text-red-400">Peta Shakemap Intensitas BMKG</span>
                      <button onClick={() => setShowShakemap(false)} className="text-gray-400 hover:text-white cursor-pointer"><X className="w-3.5 h-3.5" /></button>
                    </div>
                    <img 
                      src={`https://data.bmkg.go.id/DataMKG/TEWS/${latestQuake.Shakemap}`}
                      alt="BMKG Shakemap"
                      className="w-full h-auto rounded border border-white/10 max-h-48 object-contain bg-slate-900"
                      onError={(e) => {
                        (e.target as HTMLImageElement).src = "https://placehold.co/400x300/111827/ef4444?text=Peta+Shakemap+BMKG";
                      }}
                    />
                    <p className="text-[10px] text-gray-500 text-center italic">Grafik resmi parameter intensitas getaran gempa bumi BMKG.</p>
                  </div>
                )}
              </div>
            ) : (
              <div className="py-8 text-center text-xs text-gray-500 font-mono">
                Memuat data penting dari BMKG...
              </div>
            )}
          </div>

          {/* MAP CONFIGURATION DRAWER */}
          <div className="p-4 border-b border-white/5 bg-[#0b0f19]">
            <h4 className="text-xs font-bold uppercase tracking-wider text-gray-400 mb-2.5 flex items-center gap-1.5">
              <Layers className="w-3.5 h-3.5 text-gray-400" />
              Pengaturan Peta Visual
            </h4>
            <div className="grid grid-cols-3 gap-1.5 p-1 bg-black/40 rounded-lg border border-white/5">
              {(["dark", "streets", "satellite"] as MapStyle[]).map((style) => (
                <button
                  key={style}
                  onClick={() => setMapStyle(style)}
                  className={`py-1 text-[10px] font-bold rounded uppercase cursor-pointer transition ${
                    mapStyle === style 
                      ? "bg-red-950 text-red-400 border border-red-800" 
                      : "text-gray-400 hover:text-white hover:bg-white/5"
                  }`}
                >
                  {style === "dark" ? "🌑 Dark" : style === "streets" ? "🗺️ Jalan" : "🛰️ Satelit"}
                </button>
              ))}
            </div>
          </div>

          {/* VULNERABILITY ADVISORY */}
          <div className="p-4 mt-auto">
            <div className="p-3 bg-blue-950/20 border border-blue-500/10 rounded-xl flex gap-2.5">
              <Info className="w-4 h-4 text-blue-400 shrink-0 mt-0.5" />
              <div className="text-[11px] text-blue-300 leading-relaxed">
                <strong>Ingat Langkah Evakuasi:</strong> Jauhi kaca, berlindung di bawah meja kokoh, lindungi kepala. Setelah getaran mereda, evakuasi tertib ke ruang terbuka terbuka.
              </div>
            </div>
          </div>

        </section>

        {/* MAP & RADAR MONITOR CENTER */}
        <section className="flex-1 flex flex-col relative min-h-[300px]">
          
          {/* MAP CONTAINER */}
          <div ref={mapContainerRef} className="flex-1 w-full z-0 h-full" id="map-container"></div>

          {/* SIMULATION ACTIVE OVERLAY BANNER */}
          {ewsAlert && ewsAlert.isSimulation && (
            <div className="absolute top-4 left-4 bg-red-950/95 border border-red-800 px-3.5 py-2.5 rounded-xl z-10 flex items-center gap-3 backdrop-blur-md shadow-2xl animate-pulse">
              <div className="w-3 h-3 bg-red-500 rounded-full animate-ping"></div>
              <div>
                <p className="text-[10px] font-bold uppercase tracking-wider text-red-400 font-mono">ALARM SIMULASI AKTIF</p>
                <p className="text-xs font-bold text-white">Wave Propagation: {waveProgress}% radius</p>
              </div>
              <button 
                onClick={dismissAlert}
                className="ml-2 px-2 py-1 bg-red-700 hover:bg-red-600 rounded text-[10px] font-bold text-white transition cursor-pointer"
              >
                Reset
              </button>
            </div>
          )}

          {/* FLOATING LEGEND */}
          <div className="absolute bottom-4 left-4 bg-[#0d1321]/90 border border-white/5 p-3 rounded-xl z-10 text-xs space-y-1.5 backdrop-blur-md max-w-xs shadow-lg">
            <p className="font-bold text-gray-300 mb-1 border-b border-white/5 pb-1">Skala Magnitudo</p>
            <div className="flex items-center gap-2">
              <div className="w-3 h-3 rounded-full bg-[#ef4444]"></div>
              <span className="text-gray-400 font-mono">M &ge; 7.0 (Sangat Kuat / Merusak)</span>
            </div>
            <div className="flex items-center gap-2">
              <div className="w-3 h-3 rounded-full bg-[#f97316]"></div>
              <span className="text-gray-400 font-mono">M 6.0 - 6.9 (Sedang / Berpotensi)</span>
            </div>
            <div className="flex items-center gap-2">
              <div className="w-3 h-3 rounded-full bg-[#eab308]"></div>
              <span className="text-gray-400 font-mono">M 5.0 - 5.9 (Ringan / Dirasakan)</span>
            </div>
            <div className="flex items-center gap-2">
              <div className="w-3 h-3 rounded-full bg-[#14b8a6]"></div>
              <span className="text-gray-400 font-mono">Gempa Dirasakan Nyata (MMI)</span>
            </div>
          </div>

          {/* CRITICAL BROADCAST BANNER AT BOTTOM */}
          {ewsAlert && (
            <div className="absolute bottom-4 left-1/2 -translate-x-1/2 bg-[#ef4444] text-white px-6 py-3.5 rounded-xl z-10 shadow-2xl flex flex-wrap items-center justify-between gap-4 font-bold border border-white/20 animate-bounce max-w-[90%] md:max-w-2xl text-center">
              <div className="flex items-center gap-2.5 mx-auto">
                <Bell className="w-5 h-5 animate-swing" />
                <span className="text-xs md:text-sm tracking-tight">
                  🚨 EWS: GEMPA BARU M{ewsAlert.magnitude} - {ewsAlert.wilayah.substring(0, 75)}...
                </span>
              </div>
              <button 
                onClick={dismissAlert}
                className="bg-black hover:bg-black/80 text-white border border-white/20 px-4 py-1 rounded text-xs transition cursor-pointer shrink-0"
              >
                MATIKAN ALARM
              </button>
            </div>
          )}

        </section>

        {/* RIGHT SIMULATOR & FEEDS PANEL */}
        <section className="w-full md:w-[400px] flex flex-col border-l border-white/5 bg-[#0b0f19] overflow-y-auto max-h-[40vh] md:max-h-none z-10 shrink-0">
          
          {/* SIMULATION HUB PANEL */}
          <div className="p-4 border-b border-white/5 bg-[#0e1424]">
            <h3 className="text-xs font-bold uppercase tracking-widest text-red-400 flex items-center gap-1.5 mb-3">
              <Shield className="w-4 h-4" />
              Simulator Uji Coba EWS
            </h3>

            {/* PRESET TRIGGER BUTTONS */}
            <div className="space-y-2 mb-4">
              <span className="text-[10px] uppercase font-mono text-gray-500 block font-semibold">Gunakan Skenario Preset</span>
              <div className="grid grid-cols-2 gap-2">
                {SIMULATION_PRESETS.map((preset, index) => (
                  <button
                    key={index}
                    onClick={() => triggerPresetSimulation(preset)}
                    className="p-2.5 text-left bg-gradient-to-br from-[#121624] to-[#1a1e35] hover:from-[#1b213b] hover:to-[#242b4d] active:from-[#0d101a] border border-white/5 hover:border-red-500/20 rounded-xl transition cursor-pointer flex flex-col justify-between h-[80px]"
                  >
                    <span className="text-[11px] font-bold text-white line-clamp-1">{preset.name}</span>
                    <div className="flex items-center justify-between mt-1">
                      <span className="px-1.5 py-0.5 rounded text-[9px] font-mono font-bold bg-red-950 text-red-400 border border-red-900">
                        M {preset.magnitude}
                      </span>
                      <span className="text-[9px] text-gray-400 font-mono">{preset.kedalaman}</span>
                    </div>
                  </button>
                ))}
              </div>
            </div>

            {/* CUSTOM SIMULATOR SLIDERS */}
            <div className="space-y-3 bg-black/30 p-3.5 rounded-xl border border-white/5">
              <span className="text-[10px] uppercase font-mono text-gray-500 block font-semibold">Desain Skenario Kustom</span>
              
              <div className="space-y-1">
                <div className="flex justify-between text-xs">
                  <span className="text-gray-400">Kekuatan (Magnitudo):</span>
                  <strong className="text-red-400 font-mono font-bold">M {simMagnitude.toFixed(1)}</strong>
                </div>
                <input 
                  type="range" 
                  min="4.5" 
                  max="9.0" 
                  step="0.1" 
                  value={simMagnitude}
                  onChange={(e) => setSimMagnitude(parseFloat(e.target.value))}
                  className="w-full h-1 bg-gray-800 rounded-lg appearance-none cursor-pointer accent-red-500"
                />
              </div>

              <div className="space-y-1">
                <div className="flex justify-between text-xs">
                  <span className="text-gray-400">Kedalaman Episentrum:</span>
                  <strong className="text-yellow-400 font-mono font-bold">{simDepth} km</strong>
                </div>
                <input 
                  type="range" 
                  min="5" 
                  max="350" 
                  step="5" 
                  value={simDepth}
                  onChange={(e) => setSimDepth(parseInt(e.target.value))}
                  className="w-full h-1 bg-gray-800 rounded-lg appearance-none cursor-pointer accent-yellow-500"
                />
              </div>

              <div className="grid grid-cols-2 gap-2 text-xs">
                <div>
                  <label className="text-[10px] text-gray-400 block mb-1">Berpotensi Tsunami?</label>
                  <select 
                    value={simPotensi}
                    onChange={(e) => setSimPotensi(e.target.value)}
                    className="w-full bg-[#111625] border border-white/10 rounded px-2 py-1 text-xs text-white"
                  >
                    <option value="Tidak berpotensi tsunami">Tidak Berpotensi</option>
                    <option value="SIAGA TSUNAMI - Evakuasi Segera!">Ya (Siaga Tsunami)</option>
                  </select>
                </div>
                <div className="flex flex-col justify-end">
                  <button
                    onClick={() => setIsMapClickSimulationReady(!isMapClickSimulationReady)}
                    className={`w-full py-1 rounded text-[11px] font-bold transition flex items-center justify-center gap-1 cursor-pointer ${
                      isMapClickSimulationReady 
                        ? "bg-amber-600 text-white animate-pulse" 
                        : "bg-[#1f263d] text-gray-300 hover:bg-[#2e3758]"
                    }`}
                  >
                    <MapPin className="w-3 h-3 text-red-400" />
                    {isMapClickSimulationReady ? "Membidik Klik Peta..." : "Bidik Klik Peta"}
                  </button>
                </div>
              </div>

              <button
                onClick={() => triggerCustomSimulation(-6.175, 106.827)} // Default to Jakarta coordinates
                className="w-full mt-2 py-2 bg-red-950/80 hover:bg-red-900 border border-red-800 hover:border-red-600 rounded-lg text-xs font-bold text-red-200 transition text-center shadow cursor-pointer"
              >
                Picu Gempa Kustom (Pusat Jakarta)
              </button>
            </div>
          </div>

          {/* HISTORICAL RECENT LIST & STATISTICS */}
          <div className="flex-1 flex flex-col min-h-0">
            {/* TABS HEADER */}
            <div className="flex border-b border-white/5 bg-[#080d16]">
              <button
                onClick={() => setActiveTab("m5")}
                className={`flex-1 py-3 text-center text-xs font-bold uppercase tracking-wider border-b-2 cursor-pointer transition ${
                  activeTab === "m5" 
                    ? "border-red-500 text-red-400 bg-red-950/10" 
                    : "border-transparent text-gray-400 hover:text-white"
                }`}
              >
                M5.0+ Terbaru ({m5Feed.length})
              </button>
              <button
                onClick={() => setActiveTab("felt")}
                className={`flex-1 py-3 text-center text-xs font-bold uppercase tracking-wider border-b-2 cursor-pointer transition ${
                  activeTab === "felt" 
                    ? "border-teal-500 text-teal-400 bg-teal-950/10" 
                    : "border-transparent text-gray-400 hover:text-white"
                }`}
              >
                Dirasakan ({feltFeed.length})
              </button>
              <button
                onClick={() => setActiveTab("stats")}
                className={`flex-1 py-3 text-center text-xs font-bold uppercase tracking-wider border-b-2 cursor-pointer transition ${
                  activeTab === "stats" 
                    ? "border-amber-500 text-amber-400 bg-amber-950/10" 
                    : "border-transparent text-gray-400 hover:text-white"
                }`}
              >
                Analisis & Stats
              </button>
            </div>

            {/* TAB CONTENT PANEL */}
            <div className="flex-1 overflow-y-auto p-4 min-h-0">
              
              {/* TAB 1: M5 FEED */}
              {activeTab === "m5" && (
                <div className="space-y-2">
                  {m5Feed.length > 0 ? (
                    m5Feed.map((g, idx) => {
                      const isLatest = latestQuake && g.DateTime === latestQuake.DateTime;
                      const isSelected = selectedGempaId === g.DateTime;
                      const m = parseFloat(g.Magnitude);
                      const badgeBg = m >= 7.0 ? "bg-red-900 text-red-300 border-red-700" : (m >= 6.0 ? "bg-orange-950 text-orange-400 border-orange-800" : "bg-yellow-950 text-yellow-400 border-yellow-800");
                      
                      return (
                        <div
                          key={idx}
                          onClick={() => focusOnCoordinates(g.Lintang, g.Bujur, g.DateTime)}
                          className={`p-3 rounded-xl border transition cursor-pointer flex gap-3 text-xs ${
                            isSelected 
                              ? "bg-red-950/30 border-red-600/50" 
                              : isLatest 
                                ? "bg-red-950/15 border-red-950/60" 
                                : "bg-[#111522] border-white/5 hover:border-white/10"
                          }`}
                        >
                          <div className={`w-12 h-12 rounded-lg border flex flex-col items-center justify-center font-bold shrink-0 shadow-inner ${badgeBg}`}>
                            <span className="text-[9px] opacity-75 leading-none">M</span>
                            <span className="text-base font-black leading-none mt-0.5">{g.Magnitude}</span>
                          </div>

                          <div className="flex-1 min-w-0">
                            <div className="flex justify-between items-center mb-0.5">
                              <span className="text-gray-500 font-mono text-[10px]">{g.Jam}</span>
                              {isLatest && <span className="text-[9px] px-1.5 py-0.2 bg-red-600 text-white rounded font-bold animate-pulse">BARU</span>}
                            </div>
                            <h5 className="font-bold text-gray-200 truncate">{g.Wilayah}</h5>
                            <div className="flex gap-3 text-[10px] text-gray-400 mt-1">
                              <span>💥 {g.Kedalaman}</span>
                              <span>📍 {g.Lintang}, {g.Bujur}</span>
                            </div>
                          </div>
                        </div>
                      );
                    })
                  ) : (
                    <div className="text-center py-12 text-gray-500 text-xs">Memuat data feed BMKG...</div>
                  )}
                </div>
              )}

              {/* TAB 2: FELT FEED */}
              {activeTab === "felt" && (
                <div className="space-y-2">
                  {feltFeed.length > 0 ? (
                    feltFeed.map((g, idx) => {
                      const isSelected = selectedGempaId === g.DateTime;
                      return (
                        <div
                          key={idx}
                          onClick={() => focusOnCoordinates(g.Lintang, g.Bujur, g.DateTime)}
                          className={`p-3 rounded-xl border transition cursor-pointer flex gap-3 text-xs ${
                            isSelected 
                              ? "bg-teal-950/30 border-teal-600/50" 
                              : "bg-[#111522] border-white/5 hover:border-white/10"
                          }`}
                        >
                          <div className="w-12 h-12 rounded-lg bg-teal-950 border border-teal-800 text-teal-400 font-bold shrink-0 flex flex-col items-center justify-center shadow-inner">
                            <span className="text-[9px] opacity-75 leading-none">M</span>
                            <span className="text-base font-black leading-none mt-0.5">{g.Magnitude}</span>
                          </div>

                          <div className="flex-1 min-w-0">
                            <div className="flex justify-between items-center mb-0.5">
                              <span className="text-gray-500 font-mono text-[10px]">{g.Tanggal} | {g.Jam}</span>
                            </div>
                            <h5 className="font-bold text-gray-200 truncate">{g.Wilayah}</h5>
                            <p className="text-[10px] text-teal-300 mt-1 font-semibold truncate">📢 Dirasakan: {g.Dirasakan}</p>
                            <div className="flex gap-3 text-[10px] text-gray-500 mt-0.5">
                              <span>💥 {g.Kedalaman}</span>
                              <span>📍 {g.Lintang}, {g.Bujur}</span>
                            </div>
                          </div>
                        </div>
                      );
                    })
                  ) : (
                    <div className="text-center py-12 text-gray-500 text-xs">Memuat data felt feed BMKG...</div>
                  )}
                </div>
              )}

              {/* TAB 3: STATISTICAL INSIGHTS */}
              {activeTab === "stats" && (
                <div className="space-y-4">
                  <div className="grid grid-cols-2 gap-2.5">
                    <div className="bg-[#111625] p-3 rounded-xl border border-white/5 text-center">
                      <span className="text-[10px] text-gray-500 font-mono uppercase block">Rata-Rata Magnitudo</span>
                      <div className="text-2xl font-black text-red-500 font-display mt-1 flex items-center justify-center gap-1">
                        <TrendingUp className="w-4 h-4 text-red-500" />
                        M {stats.avgMag}
                      </div>
                      <span className="text-[9px] text-gray-400">Dari 15 Gempa Terbaru</span>
                    </div>

                    <div className="bg-[#111625] p-3 rounded-xl border border-white/5 text-center">
                      <span className="text-[10px] text-gray-500 font-mono uppercase block">Kedalaman Maksimal</span>
                      <div className="text-2xl font-black text-yellow-500 font-display mt-1 flex items-center justify-center gap-1">
                        <Compass className="w-4 h-4 text-yellow-500 animate-spin" />
                        {stats.deepest} <span className="text-xs">km</span>
                      </div>
                      <span className="text-[9px] text-gray-400">Kerak Sangat Dalam</span>
                    </div>
                  </div>

                  {/* PROPORTIONAL DEPTH DISTRIBUTION */}
                  <div className="bg-[#111625] p-4 rounded-xl border border-white/5 space-y-3">
                    <h5 className="text-xs font-bold text-white uppercase tracking-wider font-display">Tingkat Kerawanan Kedalaman</h5>
                    <div className="space-y-2">
                      <div>
                        <div className="flex justify-between text-[11px] mb-1">
                          <span className="text-gray-400 flex items-center gap-1">
                            <Flame className="w-3 h-3 text-red-400" /> Gempa Dangkal (&le; 50km)
                          </span>
                          <strong className="text-red-400 font-mono">{stats.shallowQuakesCount} / {m5Feed.length}</strong>
                        </div>
                        <div className="w-full bg-slate-900 h-2 rounded-full overflow-hidden">
                          <div 
                            className="bg-red-500 h-full rounded-full transition-all duration-1000" 
                            style={{ width: `${(stats.shallowQuakesCount / (m5Feed.length || 1)) * 100}%` }}
                          ></div>
                        </div>
                        <span className="text-[9px] text-gray-500 block mt-0.5">Potensi daya hancur infrastruktur tertinggi.</span>
                      </div>

                      <div className="pt-2 border-t border-white/5">
                        <div className="flex justify-between text-[11px] mb-1">
                          <span className="text-gray-400 flex items-center gap-1">
                            <Waves className="w-3 h-3 text-blue-400" /> Berpotensi Tsunami (M5.0+)
                          </span>
                          <strong className="text-blue-400 font-mono">{stats.warningCount} / {m5Feed.length}</strong>
                        </div>
                        <div className="w-full bg-slate-900 h-2 rounded-full overflow-hidden">
                          <div 
                            className="bg-blue-500 h-full rounded-full transition-all duration-1000" 
                            style={{ width: `${(stats.warningCount / (m5Feed.length || 1)) * 100}%` }}
                          ></div>
                        </div>
                      </div>
                    </div>
                  </div>

                  {/* BMKG EXPLAINER NOTE */}
                  <div className="p-3 bg-white/5 rounded-xl border border-white/5 text-[11px] text-gray-400 space-y-1">
                    <p className="font-bold text-gray-300">💡 Info Tambahan BMKG TEWS:</p>
                    <p className="leading-relaxed">Data gempabumi bersumber langsung dari portal resmi BMKG. Sirene audio diproses secara mandiri pada browser Anda menggunakan Web Audio API murni demi keamanan.</p>
                  </div>

                </div>
              )}

            </div>
          </div>

        </section>

      </main>

    </div>
  );
}
