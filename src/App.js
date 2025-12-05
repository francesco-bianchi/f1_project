import React, { useState, useEffect, useCallback } from 'react';
import { Calendar, Flag, Trophy, Users, Clock, Map as MapIcon, ArrowLeft, Zap, BarChart3, Activity, AlertCircle, ChevronRight, Radio, CloudRain, AlertTriangle, PlayCircle } from 'lucide-react';
import './App.css';

const API_URL = "http://localhost:3001/api";

const TEAM_COLORS = {
    "red bull": "3671C6",
    "mclaren": "FF8000",
    "ferrari": "E80020",
    "mercedes": "27F4D2",
    "aston martin": "229971",
    "alpine": "0093CC",
    "williams": "64C4FF",
    "rb": "6692FF", "visa cash app": "6692FF", "racing bulls": "6692FF", "vcarb": "6692FF",
    "sauber": "52E252", "kick sauber": "52E252", "stake": "52E252",
    "haas": "B6BABD"
};

// TRASFERIMENTI 2025 (Override manuale)
const DRIVER_TRANSFERS_2025 = {
    44: { team_name: "Ferrari", team_colour: "E80020" },   // Hamilton -> Ferrari
    55: { team_name: "Williams", team_colour: "64C4FF" },  // Sainz -> Williams
    // Aggiungi qui altri se necessario (es. Bearman -> Haas, Antonelli -> Mercedes)
};

// Componente Badge Gomme
const TyreBadge = ({ compound, age }) => {
    let color = '#fff'; let letter = 'S';
    if (compound === 'SOFT') { color = '#ff3333'; letter = 'S'; }
    if (compound === 'MEDIUM') { color = '#ffd700'; letter = 'M'; }
    if (compound === 'HARD') { color = '#f0f0f0'; letter = 'H'; }
    if (compound === 'INTERMEDIATE') { color = '#39b54a'; letter = 'I'; }
    if (compound === 'WET') { color = '#00a0e9'; letter = 'W'; }
    return <div className="tyre-badge" style={{borderColor:color, color:color}}><span className="tyre-letter">{letter}</span><span className="tyre-age">{age}L</span></div>;
};

export default function F1Dashboard() {
  const [activeTab, setActiveTab] = useState('meetings');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState(null);
  const [selectedYear, setSelectedYear] = useState(2025);
  const [allSessions, setAllSessions] = useState([]); 

  // --- STATI LIVE ---
  const [liveSession, setLiveSession] = useState(null);
  const [liveData, setLiveData] = useState([]);
  const [raceControl, setRaceControl] = useState([]);
  const [teamRadios, setTeamRadios] = useState([]);
  const [weather, setWeather] = useState(null);
  const [trackStatus, setTrackStatus] = useState('GREEN');

  // --- STATI DATI ---
  const [allDriversList, setAllDriversList] = useState([]);
  const [sessionDriversList, setSessionDriversList] = useState([]);
  const [selectedDriver, setSelectedDriver] = useState(null);
  const [driverSeasonResults, setDriverSeasonResults] = useState([]);
  const [loadingDriverStats, setLoadingDriverStats] = useState(false);
  
  const [standings, setStandings] = useState({ drivers: [], constructors: [] });
  const [loadingStandings, setLoadingStandings] = useState(false);
  
  const [selectedMeetingResult, setSelectedMeetingResult] = useState(null);
  const [selectedMeetingSchedule, setSelectedMeetingSchedule] = useState(null);
  
  const [meetingSessions, setMeetingSessions] = useState([]);
  const [sessionWinners, setSessionWinners] = useState({});
  const [loadingMeetingDetails, setLoadingMeetingDetails] = useState(false);

  const tabs = [
    { id: 'meetings', label: 'Gran Premi (Risultati)', icon: Trophy },
    { id: 'sessions', label: 'Calendario (Orari)', icon: Calendar },
    { id: 'standings', label: 'Classifiche', icon: BarChart3 },
    { id: 'drivers', label: 'Piloti', icon: Users },
    { id: 'laps', label: 'LIVE CONSOLE', icon: Activity }
  ];

  // --- HELPERS ---
  const formatTime = (seconds) => {
      if (!seconds) return '-';
      const m = Math.floor(seconds / 60);
      const s = (seconds % 60).toFixed(3);
      return m > 0 ? `${m}:${s.padStart(6, '0')}` : s;
  };

  const formatGap = (val) => {
      if (val === null || val === undefined) return '-';
      if (typeof val === 'number') return `+${val.toFixed(3)}`;
      return val;
  };

  const getDriverColor = (driver) => {
      if (driver.team_colour && driver.team_colour.length === 6 && driver.team_colour !== '000000' && driver.team_colour !== 'ffffff') {
          return `#${driver.team_colour}`;
      }
      const teamName = (driver.team_name || "").toLowerCase();
      for (const [key, color] of Object.entries(TEAM_COLORS)) {
          if (teamName.includes(key)) return `#${color}`;
      }
      return '#666';
  };

  // Funzione per applicare i trasferimenti 2025
  const apply2025Updates = (driver) => {
      if (selectedYear === 2025 && DRIVER_TRANSFERS_2025[driver.driver_number]) {
          return { ...driver, ...DRIVER_TRANSFERS_2025[driver.driver_number] };
      }
      return driver;
  };

  const isSessionLive = useCallback((session) => {
      if (!session) return false;
      const now = new Date();
      const start = new Date(session.date_start);
      const duration = session.session_type === 'Race' ? 3 * 3600000 : 1.5 * 3600000; 
      const end = session.date_end ? new Date(session.date_end) : new Date(start.getTime() + duration);
      return now >= new Date(start.getTime() - 900000) && now <= end;
  }, []);

  // --- 1. DATA LOADING ---
  useEffect(() => {
    setSelectedDriver(null); 
    setSelectedMeetingResult(null); 
    setSelectedMeetingSchedule(null);
    setError(null);

    const loadData = async () => {
        setLoading(true);
        try {
            const sessRes = await fetch(`${API_URL}/sessions/${selectedYear}`);
            if (!sessRes.ok) throw new Error("Backend offline.");
            const sessionsData = await sessRes.json();
            setAllSessions(sessionsData);

            if (selectedYear === new Date().getFullYear()) {
                setLiveSession(sessionsData.find(s => isSessionLive(s)) || null);
            }

            if (activeTab === 'standings') {
                setLoadingStandings(true);
                const [dRes, tRes] = await Promise.all([
                    fetch(`${API_URL}/standings/drivers/${selectedYear}`),
                    fetch(`${API_URL}/standings/teams/${selectedYear}`)
                ]);
                const dData = await dRes.json();
                const tData = await tRes.json();
                
                // Applica aggiornamenti 2025 alla classifica
                const updatedDrivers = dData.map(d => apply2025Updates(d));

                setStandings({
                    drivers: updatedDrivers.map(d => ({ ...d, number: d.driver_number, name: d.full_name, team: d.team_name, color: d.team_colour, points: d.points, wins: d.wins })),
                    constructors: tData.map(t => ({ name: t.team_name, color: t.team_colour, points: t.points, wins: t.wins }))
                });
                setLoadingStandings(false);

            } else if (activeTab === 'drivers' || activeTab === 'laps') {
                const dRes = await fetch(`${API_URL}/drivers/${selectedYear}`);
                const dData = await dRes.json();
                // Applica aggiornamenti 2025 alla lista piloti
                setAllDriversList(dData.map(d => apply2025Updates(d)));
            }
        } catch (e) { 
            console.error(e); 
            setError("Impossibile connettersi al Server Locale (localhost:3001)."); 
        } finally { 
            setLoading(false); 
        }
    };
    loadData();
  }, [activeTab, selectedYear, isSessionLive]);

  // --- 2. LIVE LOOP ---
  useEffect(() => {
    if (activeTab === 'laps' && liveSession) {
        const fetchLive = async () => {
            try {
                const sk = liveSession.session_key;
                const [lapsRes, posRes, intRes, stintRes, weatherRes, rcRes, radioRes, drvRes] = await Promise.allSettled([
                    fetch(`https://api.openf1.org/v1/laps?session_key=${sk}`),
                    fetch(`https://api.openf1.org/v1/position?session_key=${sk}`),
                    fetch(`https://api.openf1.org/v1/intervals?session_key=${sk}`),
                    fetch(`https://api.openf1.org/v1/stints?session_key=${sk}`),
                    fetch(`https://api.openf1.org/v1/weather?session_key=${sk}&date>=${new Date(Date.now() - 300000).toISOString()}`),
                    fetch(`https://api.openf1.org/v1/race_control?session_key=${sk}&date>=${new Date(Date.now() - 600000).toISOString()}`),
                    fetch(`https://api.openf1.org/v1/team_radio?session_key=${sk}`),
                    fetch(`https://api.openf1.org/v1/drivers?session_key=${sk}`)
                ]);

                const getData = (res) => (res.status === 'fulfilled' ? res.value.json() : []);
                const lapsData = await getData(lapsRes);
                const posData = await getData(posRes);
                const intData = await getData(intRes);
                const stintsData = await getData(stintRes);
                const weatherData = await getData(weatherRes);
                const rcData = await getData(rcRes);
                const radioData = await getData(radioRes);
                const currentSessionDrivers = await getData(drvRes);

                if (currentSessionDrivers.length > 0) setSessionDriversList(currentSessionDrivers);
                if (weatherData.length) setWeather(weatherData[weatherData.length - 1]);
                
                if (rcData.length) {
                    const sortedRC = rcData.sort((a,b) => new Date(b.date) - new Date(a.date));
                    setRaceControl(sortedRC.slice(0, 10));
                    const lastFlag = sortedRC.find(m => m.category === 'Flag' || m.category === 'SafetyCar');
                    if (lastFlag) {
                        const msg = lastFlag.message.toUpperCase();
                        if (msg.includes('SC') || msg.includes('SAFETY CAR')) setTrackStatus('SC');
                        else if (lastFlag.flag === 'RED') setTrackStatus('RED');
                        else if (lastFlag.flag === 'YELLOW') setTrackStatus('YELLOW');
                        else setTrackStatus('GREEN');
                    }
                }
                if (radioData.length) setTeamRadios(radioData.sort((a,b) => new Date(b.date) - new Date(a.date)).slice(0, 5));

                const liveDriverMap = {}; 
                allDriversList.forEach(d => liveDriverMap[d.driver_number] = d);
                currentSessionDrivers.forEach(d => liveDriverMap[d.driver_number] = apply2025Updates(d)); // Applica override anche qui
                sessionDriversList.forEach(d => liveDriverMap[d.driver_number] = apply2025Updates(d));

                const currentPos = {}; posData.forEach(p => currentPos[p.driver_number] = p.position);
                const latestIntervals = {}; 
                intData.forEach(i => {
                    if (!latestIntervals[i.driver_number] || new Date(i.date) > new Date(latestIntervals[i.driver_number].date)) 
                        latestIntervals[i.driver_number] = i; 
                });
                const currentTyres = {}; 
                stintsData.forEach(s => { 
                    if (!currentTyres[s.driver_number] || s.stint_number > currentTyres[s.driver_number].stint_number) 
                        currentTyres[s.driver_number] = s; 
                });
                
                const driverLapsHistory = {};
                lapsData.forEach(l => {
                    if (!driverLapsHistory[l.driver_number]) driverLapsHistory[l.driver_number] = [];
                    driverLapsHistory[l.driver_number].push(l);
                });

                const mergedData = Object.keys(driverLapsHistory).map(dNum => {
                    const num = parseInt(dNum);
                    const laps = driverLapsHistory[num].sort((a, b) => b.lap_number - a.lap_number);
                    const currentLap = laps[0];
                    const previousLap = laps[1];
                    let displayLap = currentLap || {};
                    let isFinished = false;

                    if (currentLap && !currentLap.duration_sector_1 && previousLap && previousLap.lap_duration) {
                        displayLap = previousLap; isFinished = true;
                    } else if (currentLap && currentLap.lap_duration) { isFinished = true; }

                    const driverInfo = liveDriverMap[num];
                    const safeInfo = driverInfo || { team_name: "", team_colour: null };
                    
                    return {
                        driver_number: num,
                        name: driverInfo ? (driverInfo.name_acronym || driverInfo.last_name?.slice(0,3).toUpperCase()) : "UNK",
                        team_color: getDriverColor(safeInfo),
                        position: currentPos[num] || 99,
                        lap_data: displayLap,
                        gap_leader: latestIntervals[num]?.gap_to_leader,
                        gap_interval: latestIntervals[num]?.interval,
                        tyre: currentTyres[num]?.compound,
                        tyre_age: currentTyres[num]?.tyre_age_at_start ? (displayLap.lap_number - currentTyres[num].lap_start + currentTyres[num].tyre_age_at_start) : 0,
                        is_finished: isFinished
                    };
                });

                mergedData.sort((a,b) => a.position - b.position);
                setLiveData(mergedData);
            } catch (e) { console.error(e); }
        };
        fetchLive();
        const i = setInterval(fetchLive, 4000);
        return () => clearInterval(i);
    }
  }, [activeTab, liveSession, allDriversList, sessionDriversList]);

  // --- RENDERERS ---

  const renderLiveDashboard = () => {
      if (!liveSession) return <div className="empty-state live-waiting"><AlertCircle size={48} color="#666"/><h2>No Live Session</h2><p>Attesa segnale dalla pista.</p></div>;
      if (!liveData.length) return <div className="laps-table-container"><div className="loading-live"><div className="spinner-small"></div><p>Sincronizzazione telemetria...</p></div></div>;

      return (
          <div className="live-dashboard-grid">
              <div className={`live-status-bar status-${trackStatus}`}>
                  <div className="track-status-text">{trackStatus === 'GREEN' ? "TRACK CLEAR" : trackStatus}</div>
                  {weather && <div className="weather-info"><CloudRain size={16}/><span>{weather.air_temperature}°C Air</span><span>|</span><span>{weather.track_temperature}°C Track</span></div>}
              </div>
              <div className="live-content-wrapper">
                  <div className="live-main-table">
                      <table className="laps-table live-table">
                          <thead><tr><th>Pos</th><th>Pilota</th><th>Gap Lead</th><th>Interval</th><th>Tyre</th><th>S1</th><th>S2</th><th>S3</th><th className="time-header">Tempo</th></tr></thead>
                          <tbody>{liveData.map((d) => (
                              <tr key={d.driver_number} className={d.is_finished ? 'lap-finished-row' : ''}>
                                  <td className="pos-col">{d.position}</td>
                                  <td className="driver-col"><div className="driver-live-info"><div className="team-stripe" style={{background: d.team_color}}></div><span className="driver-acronym">{d.name}</span></div></td>
                                  <td className="gap-col" style={{color:'#e10600', fontWeight:'bold'}}>{d.position === 1 ? 'LEADER' : formatGap(d.gap_leader)}</td>
                                  <td className="gap-col">{d.position === 1 ? '-' : formatGap(d.gap_interval)}</td>
                                  <td><TyreBadge compound={d.tyre} age={d.tyre_age} /></td>
                                  <td className={`sector-col ${d.lap_data.duration_sector_1 ? 'done' : ''}`}>{d.lap_data.duration_sector_1?.toFixed(1) || ''}</td>
                                  <td className={`sector-col ${d.lap_data.duration_sector_2 ? 'done' : ''}`}>{d.lap_data.duration_sector_2?.toFixed(1) || ''}</td>
                                  <td className={`sector-col ${d.lap_data.duration_sector_3 ? 'done' : ''}`}>{d.lap_data.duration_sector_3?.toFixed(1) || ''}</td>
                                  <td className="time-col">{d.is_finished ? <span className="final-time">{formatTime(d.lap_data.lap_duration)}</span> : <span className="running-time">GIRO {d.lap_data.lap_number}</span>}</td>
                              </tr>
                          ))}</tbody>
                      </table>
                  </div>
                  <div className="live-sidebar">
                      <div className="sidebar-section"><h4><AlertTriangle size={16}/> Race Control</h4><div className="scrolling-feed">{raceControl.map((rc,i)=><div key={i} className="feed-item"><span className="feed-time">{new Date(rc.date).toLocaleTimeString([],{hour:'2-digit',minute:'2-digit'})}</span><span className="feed-msg">{rc.message}</span></div>)}</div></div>
                      <div className="sidebar-section"><h4><Radio size={16}/> Team Radio</h4><div className="scrolling-feed">{teamRadios.map((rad,i)=><div key={i} className="feed-item radio-item"><div className="radio-header"><span className="radio-driver">#{rad.driver_number}</span></div><a href={rad.recording_url} target="_blank" rel="noreferrer" className="play-btn"><PlayCircle size={20}/> Play</a></div>)}</div></div>
                  </div>
              </div>
          </div>
      );
  };

  const renderMeetings = () => {
    if(selectedMeetingResult) {
        return (
            <div className="detail-view-container">
                <button className="back-button" onClick={()=>setSelectedMeetingResult(null)}><ArrowLeft size={20} /> Indietro</button>
                <div className="meeting-header-hero"><div className="meeting-hero-info"><h1>{selectedMeetingResult.meeting_name}</h1><p className="hero-circuit">🏁 {selectedMeetingResult.circuit_short_name || selectedMeetingResult.location}</p></div></div>
                <div className="sessions-timeline"><h3>Albo d'Oro Weekend</h3>{loadingMeetingDetails?<div className="spinner"></div>:<div className="timeline-list">{meetingSessions.map(s=>{
                        let label = "Leader";
                        if(s.session_type==='Qualifying') label="Pole Position";
                        if(s.session_type==='Race' || s.session_type==='Sprint') label="Vincitore";
                        const w = sessionWinners[s.session_key];
                        return (
                        <div key={s.session_key} className="timeline-item"><div className="timeline-left"><span className={`session-badge-timeline ${s.session_type.substring(0,3).toLowerCase()}`}>{s.session_type}</span></div><div className="timeline-content"><div className="timeline-marker"></div><div className="timeline-card winner-card"><div className="winner-label">{label}</div><div className="winner-name">{w?<><Trophy size={14} color="#FFD700" style={{marginRight:5}}/><span style={{color:w.color?`#${w.color}`:'fff'}}>{w.name}</span></>:<span style={{color:'#666'}}>--</span>}</div></div></div></div>
                        )})}</div>}</div>
            </div>
        );
    }
    const unique=[]; const seen=new Set(); allSessions.forEach(s=>{if(!seen.has(s.meeting_key)){seen.add(s.meeting_key); unique.push(s)}});
    if(!unique.length) return <div className="empty-state">Nessun GP trovato.</div>;
    return <div className="meetings-grid">{unique.map(m=><div key={m.meeting_key} className="meeting-card clickable" onClick={()=>setSelectedMeetingResult(m)}><div className="meeting-content"><div className="meeting-info"><h3 className="meeting-title">{m.meeting_name}</h3><p className="meeting-location"><MapIcon size={14}/> {m.location}</p></div><ChevronRight size={20} className="meeting-arrow"/></div></div>)}</div>;
  };

  const renderSessionsSchedule = () => {
    if(selectedMeetingSchedule) {
        const currentSessions = allSessions.filter(s => s.meeting_key === selectedMeetingSchedule.meeting_key).sort((a,b)=>new Date(a.date_start)-new Date(b.date_start));
        return (
            <div className="detail-view-container">
                <button className="back-button" onClick={()=>setSelectedMeetingSchedule(null)}><ArrowLeft size={20}/> Indietro</button>
                <div className="meeting-header-hero"><h1>{selectedMeetingSchedule.meeting_name}</h1><p>📅 {selectedMeetingSchedule.circuit_short_name || selectedMeetingSchedule.location}</p></div>
                <div className="sessions-timeline"><div className="timeline-list">{currentSessions.map(s=>(<div key={s.session_key} className="timeline-item"><div className="timeline-left" style={{minWidth:'100px', fontWeight:'bold', color:'#e10600'}}>{new Date(s.date_start).toLocaleDateString([],{weekday:'short', day:'numeric'})}</div><div className="timeline-content" style={{flex:1}}><div className="timeline-card" style={{flexDirection:'row',justifyContent:'space-between',alignItems:'center'}}><span style={{fontSize:'1.1rem',fontWeight:'bold'}}>{s.session_name}</span><span style={{fontFamily:'monospace',background:'#333',padding:'4px 8px',borderRadius:'4px'}}>{new Date(s.date_start).toLocaleTimeString([],{hour:'2-digit',minute:'2-digit'})}</span></div></div></div>))}</div></div>
            </div>
        );
    }
    const unique=[]; const seen=new Set(); allSessions.forEach(s=>{if(!seen.has(s.meeting_key)){seen.add(s.meeting_key); unique.push(s)}});
    return <div className="meetings-grid">{unique.map(m=><div key={m.meeting_key} className="meeting-card clickable" onClick={()=>setSelectedMeetingSchedule(m)}><div className="meeting-content"><div className="meeting-info"><h3 className="meeting-title">{m.meeting_name}</h3><p className="meeting-location">📅 {m.circuit_short_name || m.location}</p></div><ChevronRight size={20} className="meeting-arrow"/></div></div>)}</div>;
  };

  const renderStandings = () => {
    if (loadingStandings) return <div className="loading-state"><div className="spinner"></div></div>;
    return <div className="standings-container"><div className="standings-column"><div className="standings-header-box"><Trophy size={24} color="#FFD700"/><h3>Piloti {selectedYear}</h3></div><table className="standings-table"><thead><tr><th>#</th><th>Pilota</th><th>Team</th><th>Punti</th></tr></thead><tbody>{standings.drivers.map((d,i)=><tr key={d.number} className={i<3?'podium-row':''}><td className="pos-cell">{i+1}</td><td className="driver-cell-st"><div className="color-marker" style={{backgroundColor: getDriverColor(d)}}></div>{d.name}</td><td className="team-cell-st">{d.team}</td><td className="points-cell">{d.points}</td></tr>)}</tbody></table></div><div className="standings-column"><div className="standings-header-box"><Zap size={24} color="#e10600"/><h3>Costruttori {selectedYear}</h3></div><table className="standings-table"><thead><tr><th>#</th><th>Team</th><th>Punti</th></tr></thead><tbody>{standings.constructors.map((t,i)=><tr key={t.name} className={i===0?'podium-row':''}><td className="pos-cell">{i+1}</td><td className="driver-cell-st"><div className="color-marker" style={{backgroundColor: getDriverColor({team_name: t.name, team_colour: t.color})}}></div>{t.name}</td><td className="points-cell">{t.points}</td></tr>)}</tbody></table></div></div>;
  };

  const renderDrivers = () => {
    if (selectedDriver) return <div className="driver-detail-container"><button className="back-button" onClick={()=>setSelectedDriver(null)}><ArrowLeft size={20}/> Lista</button><div className="driver-detail-header" style={{borderColor: getDriverColor(selectedDriver)}}><div className="driver-detail-info"><div className="driver-big-number" style={{color: getDriverColor(selectedDriver)}}>{selectedDriver.driver_number}</div><div><h2>{selectedDriver.full_name}</h2><p className="driver-team-large">{selectedDriver.team_name}</p></div></div>{selectedDriver.headshot_url&&<img src={selectedDriver.headshot_url} alt="driver" className="driver-headshot"/>}</div><div className="driver-laps-section"><h3>Storico {selectedYear}</h3>{loadingDriverStats?<div className="spinner"></div>:<table className="laps-table"><thead><tr><th>GP</th><th>Tipo</th><th>Pos</th></tr></thead><tbody>{driverSeasonResults.map((r,i)=>(<tr key={i}><td className="gp-name-cell">{r.meeting_name}</td><td>{r.session_type}</td><td><span className={`pos-badge pos-${r.position}`}>{r.position}</span></td></tr>))}</tbody></table>}</div></div>;
    return <div className="drivers-grid">{allDriversList.map(d=><div key={d.driver_number} className="driver-card clickable" onClick={()=>setSelectedDriver(d)}><div className="driver-content"><div className="driver-number">{d.driver_number}</div><div className="driver-info"><h3 className="driver-name">{d.full_name}</h3><p className="driver-team">{d.team_name}</p></div></div><div className="team-color-bar" style={{backgroundColor: getDriverColor(d)}}></div></div>)}</div>;
  };

  return (
    <div className="f1-dashboard">
      <div className="container">
        <div className="header"><div className="header-content"><Trophy size={48}/><div className="header-text"><h1>Formula 1 Dashboard</h1><p>Season {selectedYear}</p></div></div><select value={selectedYear} onChange={(e)=>setSelectedYear(Number(e.target.value))} className="year-select">{[2025,2024,2023].map(y=><option key={y} value={y}>{y}</option>)}</select></div>
        <div className="tabs-container"><div className="tabs">{tabs.map(t=><button key={t.id} onClick={()=>setActiveTab(t.id)} className={`tab ${activeTab===t.id?'active':''}`}><t.icon size={18}/> {t.label} {t.id==='laps'&&liveSession&&<span className="live-dot-tab"></span>}</button>)}</div></div>
        <div className="content">
          {loading && activeTab!=='laps' && <div className="loading-state"><div className="spinner"></div><p>Lettura DB...</p></div>}
          {!loading && !error && (
             <>
               {activeTab==='meetings' && renderMeetings()}
               {activeTab==='sessions' && renderSessionsSchedule()}
               {activeTab==='standings' && renderStandings()}
               {activeTab==='drivers' && renderDrivers()}
               {activeTab==='laps' && renderLiveDashboard()}
             </>
          )}
          {error && <div className="error-state"><AlertCircle size={24}/> <p>{error}</p></div>}
        </div>
      </div>
    </div>
  );
}