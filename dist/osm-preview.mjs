// Experimental browser importer. No map or network request is started on page load.
import { loadImportedSource } from './app.mjs';
import { buildOverpassQuery, osmToPolispec, syntheticStreetData, validateStudyArea } from './osm-import.mjs';

const dialog = document.getElementById('osmDialog');
const form = document.getElementById('osmForm');
const feedback = document.getElementById('osmStatus');
const fetchButton = document.getElementById('fetchOsm');
const sampleButton = document.getElementById('demoOsm');
const fileButton = document.getElementById('fileOsm');
const fileInput = document.getElementById('osmJson');

function status(message, error = false) {
    feedback.textContent = message;
    feedback.classList.toggle('error', error);
}

function readStudyArea() {
    const latitude = document.getElementById('osmLatitude').valueAsNumber;
    const longitude = document.getElementById('osmLongitude').valueAsNumber;
    const radiusFeet = document.getElementById('osmRadius').valueAsNumber;
    validateStudyArea(latitude, longitude, radiusFeet);
    return {latitude, longitude, radiusFeet};
}

function setBusy(busy) {
    fetchButton.disabled = busy;
    sampleButton.disabled = busy;
    fileButton.disabled = busy;
}

function importData(data, area, synthetic = false) {
    const result = osmToPolispec(data, {...area, synthetic});
    loadImportedSource(result.source);
    const summary = 'Imported ' + result.segmentCount + ' of ' + result.totalSegments + ' road segments. ' +
        result.estimatedWidths + ' widths estimated; ' + result.skippedGradeSeparated + ' grade-separated ways skipped.';
    // The dialog remains open briefly so the import limitations are visible; closing shows the model.
    status(summary + ' Close this dialog to explore the model.');
}

document.getElementById('openOsm').onclick = () => { status(''); dialog.showModal(); };
document.getElementById('closeOsm').onclick = () => dialog.close();
form.addEventListener('submit', async event => {
    event.preventDefault();
    if (!form.reportValidity()) return;
    let timeout;
    try {
        const area = readStudyArea();
        const query = buildOverpassQuery(area.latitude, area.longitude, area.radiusFeet);
        setBusy(true);
        status('Fetching roads from OpenStreetMap…');
        const controller = new AbortController();
        timeout = setTimeout(() => controller.abort(), 35000);
        const response = await fetch('https://overpass-api.de/api/interpreter', {
            method: 'POST', body: new URLSearchParams({data: query}), signal: controller.signal,
            credentials: 'omit'
        });
        if (!response.ok) throw new Error('Overpass returned HTTP ' + response.status + '. Try again later or open saved JSON.');
        const data = await response.json();
        if (data.remark) throw new Error('Overpass returned an incomplete response. Try a smaller area or retry later.');
        importData(data, area);
    } catch (error) {
        status(error.name === 'AbortError' ? 'The public Overpass request timed out. Try a smaller area or open saved JSON.' : error.message, true);
    } finally {
        clearTimeout(timeout);
        setBusy(false);
    }
});
sampleButton.onclick = () => {
    try {
        const area = readStudyArea();
        importData(syntheticStreetData(area.latitude, area.longitude), area, true);
    } catch (error) { status(error.message, true); }
};
fileButton.onclick = () => {
    if (form.reportValidity()) fileInput.click();
};
fileInput.onchange = async () => {
    try {
        if (!fileInput.files.length) return;
        const file = fileInput.files[0];
        if (file.size > 8 * 1024 * 1024) throw new Error('Choose an Overpass JSON file under 8 MB.');
        importData(JSON.parse(await file.text()), readStudyArea());
    } catch (error) { status(error.message, true); }
    finally { fileInput.value = ''; }
};
