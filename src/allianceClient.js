export const leagueSource = "https://ftc-events.firstinspires.org/2026/region/USCANO/league/EBH";
export const scoutSource = "https://ftcscout-api.mmathijs.nl/rest/v1/leagues/2026/USCANO/EBH/teams";

// Team names from the FIRST roster. Rankings are retrieved separately from FTCScout.
export const leagueRoster = new Map([
  [16278, "Error 404 - Team Not Found"], [24689, "AcaBots"], [18134, "Short Circuits"],
  [21419, "Circuit Breakers"], [22047, "The Tell-Tale Parts"], [3470, "The Patriots"],
  [37260, "Chips’n Salsa"], [37264, "Ctrl-Alt-Defeat! (FTC)"], [37259, "Bacon."],
  [37263, "Steel Soldiers"], [4998, "SPQR - Senātus Populusque Rōboticus"],
  [24610, "Raspberry Pilots"], [35831, "Down-A-Creek Robotics"], [37261, "We Brake For Kevin"],
  [37265, "The Troubled Shooters"], [21402, "Clankers"], [21027, "AHS Robotics"],
  [37266, "The Hive Minds"],
]);

export async function allianceRequest(client, action, { body, params } = {}) {
  const query = new URLSearchParams({ action, ...params });
  const { data: { session }, error } = await client.auth.getSession();
  if (error || !session) throw new Error("Log in to open Alliance scouting.");
  let response;
  try {
    response = await fetch(`/api/alliance?${query}`, {
      method: body ? "POST" : "GET",
      headers: { Authorization: `Bearer ${session.access_token}`, "Content-Type": "application/json" },
      body: body ? JSON.stringify(body) : undefined,
    });
  } catch {
    throw new Error("Alliance scouting is temporarily unavailable. Try again.");
  }
  const data = await response.json().catch(() => null);
  if (response.ok && data) return data;
  throw new Error(data?.message ?? "Alliance scouting is temporarily unavailable. Try again.");
}

export async function encodePhoto(file) {
  if (!["image/jpeg", "image/png", "image/webp"].includes(file.type) || file.size > 15_000_000) {
    throw new Error("Use JPEG, PNG, or WebP photos under 15 MB.");
  }
  let bitmap;
  try {
    bitmap = await createImageBitmap(file);
    const canvas = document.createElement("canvas");
    const context = canvas.getContext("2d", { alpha: false });
    for (const [maxSize, quality] of [[1800, 0.84], [1350, 0.76], [1000, 0.7]]) {
      const scale = Math.min(1, maxSize / Math.max(bitmap.width, bitmap.height));
      canvas.width = Math.max(1, Math.round(bitmap.width * scale));
      canvas.height = Math.max(1, Math.round(bitmap.height * scale));
      context.fillStyle = "#fff";
      context.fillRect(0, 0, canvas.width, canvas.height);
      context.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
      const photo = canvas.toDataURL("image/jpeg", quality);
      if (photo.length <= 600_000) return photo;
    }
  } catch {
    throw new Error("A photo couldn’t be opened. Try exporting it as a JPEG.");
  } finally {
    bitmap?.close();
  }
  throw new Error("A photo is too large. Crop it to the scouting sheet or robot and try again.");
}
