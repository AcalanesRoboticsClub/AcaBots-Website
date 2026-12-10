import { useEffect, useRef, useState } from "react";
import { allianceRequest, encodePhoto, leagueRoster, leagueSource, scoutSource } from "./allianceClient.js";

function MatchForm({ client, onSaved }) {
  const [kind, setKind] = useState("ours");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const draftId = useRef(null);

  async function save(event) {
    event.preventDefault();
    const form = event.currentTarget;
    const values = new FormData(form);
    const files = values.getAll("photos").filter((file) => file.size);
    if (files.length > 3) {
      setError("Choose up to three photos per record.");
      return;
    }
    setBusy(true);
    setError("");
    draftId.current ??= crypto.randomUUID();
    try {
      const photos = await Promise.all(files.map(encodePhoto));
      const { match } = await allianceRequest(client, "save", { body: {
        id: draftId.current, kind,
        team: kind === "ours" ? 24689 : Number(values.get("team")),
        event: values.get("event"), match: values.get("match"),
        auto_score: values.get("auto") === "" ? null : Number(values.get("auto")),
        teleop_score: values.get("teleop") === "" ? null : Number(values.get("teleop")),
        notes: values.get("notes"), recording: values.get("recording"), photos,
      } });
      form.reset();
      setKind("ours");
      draftId.current = null;
      onSaved(match);
    } catch (requestError) {
      setError(requestError.message);
    } finally {
      setBusy(false);
    }
  }

  return <details className="member-panel match-entry">
    <summary>Log a match</summary>
    <form className="member-form" onSubmit={save}>
      <fieldset disabled={busy}>
        <legend className="visually-hidden">Scouting record</legend>
        <div className="member-fields">
          <label>Match type <select value={kind} onChange={(event) => setKind(event.target.value)}>
            <option value="ours">AcaBots match</option><option value="scouted">Other team</option>
          </select></label>
          {kind === "scouted" && <label>FTC team number <input type="number" name="team" min="1" max="99999" required /></label>}
          <label>Event <input name="event" maxLength={80} placeholder="NorCal EBH Meet 2" required /></label>
          <label>Match <input name="match" maxLength={40} placeholder="Qualification 12" /></label>
          <label>Autonomous points <input type="number" name="auto" min="0" max="999" /></label>
          <label>TeleOp points <input type="number" name="teleop" min="0" max="999" /></label>
          <label>Recording URL <input type="url" name="recording" placeholder="https://" maxLength={500} /></label>
        </div>
        <label>Scouting notes <textarea name="notes" maxLength={1500} rows={3}
          placeholder="Robot tasks, consistency, endgame, and how it worked with its partner." /></label>
        <label>Scouting-sheet or match photos
          <input type="file" name="photos" multiple accept="image/jpeg,image/png,image/webp" />
        </label>
        <p className="member-hint">Upload up to three JPEG, PNG, or WebP photos. Saved photos are shared with approved AcaBots members.</p>
        <button className="button button-blue">{busy ? "Saving…" : "Save match"}</button>
      </fieldset>
      {error && <p className="account-error" role="alert">{error}</p>}
    </form>
  </details>;
}

function MatchDetails({ match, client, close, onPhotosSaved }) {
  const dialog = useRef(null);
  const [photos, setPhotos] = useState(null);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [uploading, setUploading] = useState(false);
  useEffect(() => {
    if (!dialog.current.open) dialog.current.showModal();
    let active = true;
    allianceRequest(client, "photos", { params: { id: match.id } }).then(({ photos }) => {
      if (active) setPhotos(photos);
    }).catch((requestError) => {
      if (active) setError(requestError.message);
    });
    return () => { active = false; };
  }, [client, match.id]);

  async function upload(event) {
    event.preventDefault();
    const form = event.currentTarget;
    const files = new FormData(form).getAll("photos").filter((file) => file.size);
    setNotice("");
    setError("");
    if (!files.length || files.length > 3 - photos.length) {
      setError(`Choose between one and ${3 - photos.length} photos.`);
      return;
    }
    setUploading(true);
    try {
      const images = await Promise.all(files.map(encodePhoto));
      const { photos: saved } = await allianceRequest(client, "append-photos", {
        body: { id: match.id, photos: images },
      });
      form.reset();
      setPhotos(saved);
      onPhotosSaved(match.id, saved.length);
      setNotice("Photos saved and shared with approved AcaBots members.");
    } catch (requestError) {
      setError(requestError.message);
    } finally {
      setUploading(false);
    }
  }

  return <dialog className="account-dialog match-details" ref={dialog} onClose={close}
    onCancel={(event) => { if (uploading) event.preventDefault(); }} aria-labelledby="match-heading">
    <button className="account-close" type="button" aria-label="Close match" disabled={uploading}
      onClick={() => dialog.current.close()}>×</button>
    <h2 id="match-heading">{match.event}</h2>
    <p>Team {match.team}{match.match && ` · ${match.match}`}</p>
    {match.notes && <p className="match-notes">{match.notes}</p>}
    {match.recording && <p><a href={match.recording} target="_blank" rel="noreferrer">Open recording</a></p>}
    {!photos && !error && <p role="status">Loading photos…</p>}
    {photos && photos.length < 3 && <form className="member-form" onSubmit={upload}>
      <label>Choose match photos
        <input type="file" name="photos" required multiple={photos.length < 2} disabled={uploading}
          accept="image/jpeg,image/png,image/webp" />
      </label>
      <p className="member-hint">{3 - photos.length} photo slots available. Approved members can view uploads on any device.</p>
      <button className="button button-blue" disabled={uploading}>{uploading ? "Uploading…" : "Upload photos"}</button>
    </form>}
    {notice && <p role="status">{notice}</p>}
    {error && <p className="account-error" role="alert">{error}</p>}
    {photos?.map((src, index) => <img key={index} src={src} alt={`Scouting photo ${index + 1} for team ${match.team}`} />)}
  </dialog>;
}

function LeagueBoard({ client, onTeam }) {
  const [teams, setTeams] = useState(null);
  const [error, setError] = useState("");
  const [search, setSearch] = useState("");
  const [attempt, setAttempt] = useState(0);
  useEffect(() => {
    let active = true;
    allianceRequest(client, "league").then(({ teams }) => {
      const ranked = new Set(teams.map(({ team }) => team));
      if (active) setTeams([...teams, ...Array.from(leagueRoster.keys()).filter((team) => !ranked.has(team)).map((team) => ({ team }))]);
    }).catch((requestError) => {
      if (active) setError(requestError.message);
    });
    return () => { active = false; };
  }, [client, attempt]);

  const visible = teams?.filter(({ team }) =>
    `${team} ${leagueRoster.get(team) ?? ""}`.toLowerCase().includes(search.trim().toLowerCase()));
  return <section className="member-panel" aria-labelledby="league-heading">
    <h2 id="league-heading">NorCal East Bay Hills</h2>
    <p className="member-hint">BIOBUZZ 2026–27 · <a href={leagueSource} target="_blank" rel="noreferrer">FIRST standings</a> · <a href={scoutSource} target="_blank" rel="noreferrer">FTCScout data</a></p>
    <div className="member-form"><label>Find a team <input type="search" value={search} onChange={(event) => setSearch(event.target.value)} /></label></div>
    {error ? <><p className="account-error" role="alert">{error}</p><button className="meeting-text-button" type="button"
      onClick={() => { setError(""); setAttempt((value) => value + 1); }}>Retry standings</button></> :
      !teams ? <p role="status">Loading league standings…</p> : visible.length ? <div className="member-table-wrap">
        <table className="member-table">
          <thead><tr><th>Rank</th><th>Team</th><th>W–L–T</th><th>Ranking pts</th><th>Avg match pts</th></tr></thead>
          <tbody>{visible.map((team) => <tr key={team.team}>
            <td>{team.rank ?? "—"}</td>
            <td><a href={`https://ftc-events.firstinspires.org/2026/team/${team.team}`} target="_blank" rel="noreferrer">
              {team.team} · {leagueRoster.get(team.team) ?? "Team profile"}</a>
              <button className="meeting-text-button team-filter" type="button" onClick={() => onTeam(team.team)}>Scouting records</button></td>
            <td>{team.wins == null ? "—" : `${team.wins}–${team.losses}–${team.ties}`}</td>
            <td>{team.rankingPoints?.toFixed(2) ?? "—"}</td><td>{team.avgMatchPoints?.toFixed(1) ?? "—"}</td>
          </tr>)}</tbody>
        </table>
      </div> : <p>No league teams match that search.</p>}
  </section>;
}

export function Alliance({ client }) {
  const [view, setView] = useState("records");
  const [matches, setMatches] = useState(null);
  const [listError, setListError] = useState("");
  const [refresh, setRefresh] = useState(0);
  const [page, setPage] = useState(0);
  const [filter, setFilter] = useState("");
  const [activeMatch, setActiveMatch] = useState(null);
  const [notice, setNotice] = useState("");
  const [selection, setSelection] = useState([]);
  const [analysis, setAnalysis] = useState(null);
  const [analysisError, setAnalysisError] = useState("");
  const [analyzing, setAnalyzing] = useState(false);

  useEffect(() => {
    let active = true;
    allianceRequest(client, "list", { params: { page: String(page), team: filter } }).then((data) => {
      if (active) setMatches(data);
    }).catch((error) => {
      if (active) setListError(error.message);
    });
    return () => { active = false; };
  }, [client, page, filter, refresh]);

  function showRecords(team, nextPage = 0) {
    setView("records");
    if (team === filter && nextPage === page) return;
    setFilter(team);
    setPage(nextPage);
    setMatches(null);
    setListError("");
    setSelection([]);
    setAnalysis(null);
    setAnalysisError("");
  }

  function onSaved(match) {
    showRecords("");
    setRefresh((value) => value + 1);
    setNotice(`Saved ${match.event} for team ${match.team}.`);
  }

  function onPhotosSaved(id, photoCount) {
    setMatches((current) => current && {
      ...current,
      matches: current.matches.map((match) => match.id === id ? { ...match, photo_count: photoCount } : match),
    });
    setAnalysis(null);
  }

  function toggle(id) {
    setSelection((previous) => previous.includes(id) ? previous.filter((key) => key !== id) : [...previous, id]);
    setAnalysis(null);
    setAnalysisError("");
  }

  async function analyze() {
    setAnalyzing(true);
    setAnalysisError("");
    setAnalysis(null);
    try {
      setAnalysis(await allianceRequest(client, "analyze", { body: { ids: selection } }));
    } catch (error) {
      setAnalysisError(error.message);
    } finally {
      setAnalyzing(false);
    }
  }

  if (listError) return <div className="member-panel">
    <p className="account-error" role="alert">{listError}</p>
    <button className="button button-blue" onClick={() => { setListError(""); setRefresh((value) => value + 1); }}>Retry</button>
  </div>;

  return <div className="alliance-view">
    <div className="alliance-switch" aria-label="Scouting views">
      <button type="button" aria-pressed={view === "records"} disabled={analyzing} onClick={() => setView("records")}>Match log</button>
      <button type="button" aria-pressed={view === "league"} disabled={!matches || analyzing} onClick={() => setView("league")}>League teams</button>
    </div>
    {view === "league" ? <LeagueBoard client={client} onTeam={(team) => showRecords(String(team))} /> :
      !matches ? <p role="status">Loading match log…</p> : <>
        <MatchForm client={client} onSaved={onSaved} />
        {notice && <p role="status">{notice}</p>}
        <section className="member-panel" aria-labelledby="log-heading">
          <div className="member-panel-title"><h2 id="log-heading">{filter ? `Team ${filter} records` : "Match log"}</h2>
            {filter && <button className="meeting-text-button" type="button" disabled={analyzing} onClick={() => showRecords("")}>Show all teams</button>}
          </div>
          {matches.matches.length ? <>
            <div className="member-table-wrap">
              <table className="member-table">
                <thead><tr><th>Review</th><th>Event / match</th><th>Team</th><th>Auto</th><th>TeleOp</th><th>Photos</th></tr></thead>
                <tbody>{matches.matches.map((match) => <tr key={match.id}>
                  <td><input type="checkbox" aria-label={`Select ${match.event}, ${match.match ?? "match"}, team ${match.team}`}
                    checked={selection.includes(match.id)} disabled={analyzing || (selection.length >= 4 && !selection.includes(match.id))}
                    onChange={() => toggle(match.id)} /></td>
                  <td><button type="button" className="meeting-text-button" onClick={() => setActiveMatch(match)}>{match.event}</button>
                    <small>{match.match || "Match number unavailable"}</small></td>
                  <td>{match.team}{match.kind === "ours" && <small>AcaBots</small>}</td>
                  <td>{match.auto_score ?? "—"}</td><td>{match.teleop_score ?? "—"}</td><td><button type="button" className="meeting-text-button" onClick={() => setActiveMatch(match)}
                    aria-label={`${match.photo_count ? "View or add photos" : "Add photos"} for ${match.event}, team ${match.team}`}>
                    {match.photo_count ? `Photos (${match.photo_count})` : "Add photos"}</button></td>
                </tr>)}</tbody>
              </table>
            </div>
            {(page > 0 || matches.hasMore) && <div className="member-pagination">
              <button className="meeting-text-button" type="button" disabled={page === 0 || analyzing} onClick={() => showRecords(filter, page - 1)}>Previous</button>
              <span>Page {page + 1}</span>
              <button className="meeting-text-button" type="button" disabled={!matches.hasMore || analyzing} onClick={() => showRecords(filter, page + 1)}>Next</button>
            </div>}
          </> : <p>{filter ? "No scouting records for this team yet." : "No matches logged yet. Add a match to start your scouting sheet."}</p>}
        </section>
        <section className="member-panel" aria-labelledby="analysis-heading">
          <h2 id="analysis-heading">Hanzo recommendations</h2>
          <p className="member-hint">{matches.analysisReady
            ? "Select up to four records. Hanzo receives their notes and photos and uses public league standings."
            : "Recommendations will be available when the club connects Hanzo."}</p>
          <button className="button button-blue" disabled={!matches.analysisReady || !selection.length || analyzing} onClick={analyze}>
            {analyzing ? "Analyzing…" : `Analyze selected (${selection.length})`}
          </button>
          {analysisError && <p className="account-error" role="alert">{analysisError}</p>}
          {analysis && <div role="status">
            {!analysis.hasLeagueData && <p className="member-hint">FTCScout was unavailable. This analysis used the selected match records.</p>}
            <p className="match-notes">{analysis.recommendation}</p>
          </div>}
        </section>
      </>}
    {activeMatch && <MatchDetails match={activeMatch} client={client} close={() => setActiveMatch(null)} onPhotosSaved={onPhotosSaved} />}
  </div>;
}
