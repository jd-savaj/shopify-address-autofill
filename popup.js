document.addEventListener("DOMContentLoaded", () => {
    const countryEl = document.getElementById("country");
    const stateEl = document.getElementById("state");
    const fillBtn = document.getElementById("fillBtn");
    const statusEl = document.getElementById("status");
    const resultsEl = document.getElementById("results");

    const COUNTRIES = Array.isArray(SHOPIFY_COUNTRIES)
        ? SHOPIFY_COUNTRIES
        : [];

    const normalize = value => String(value || "")
        .normalize("NFD")
        .replace(/[\u0300-\u036f]/g, "")
        .toLowerCase()
        .replace(/[^a-z0-9]+/g, " ")
        .trim();

    function setStatus(message, type = "") {
        statusEl.textContent = message;
        statusEl.className = "status " + type;
    }

    function updateButtonState() {
        const country = getSelectedCountry();

        const hasStates = country &&
            Array.isArray(country.provinces) &&
            country.provinces.length > 0;

        fillBtn.disabled = !country ||
            (hasStates && !stateEl.value);
    }

    function getSelectedCountry() {
        return COUNTRIES.find(
            country => country.code === countryEl.value
        );
    }

    function getSelectedProvince() {
        const country = getSelectedCountry();

        if (!country || !Array.isArray(country.provinces)) {
            return null;
        }

        return country.provinces.find(
            province => String(province.code || province.name) === stateEl.value
        ) || null;
    }

    function populateCountries() {
        countryEl.innerHTML = '<option value="">Select Country</option>';

        COUNTRIES
            .filter(country => country.code && country.name)
            .sort((a, b) => a.name.localeCompare(b.name))
            .forEach(country => {
                const option = document.createElement("option");

                option.value = country.code;
                option.textContent = country.name;

                countryEl.appendChild(option);
            });
    }

    function populateStates() {
        const country = getSelectedCountry();

        stateEl.innerHTML =
            '<option value="">Select State / Province</option>';

        if (
            !country ||
            !Array.isArray(country.provinces) ||
            country.provinces.length === 0
        ) {
            stateEl.disabled = true;
            updateButtonState();
            return;
        }

        country.provinces
            .filter(province => province.name)
            .sort((a, b) => a.name.localeCompare(b.name))
            .forEach(province => {
                const option = document.createElement("option");

                option.value = province.code || province.name;
                option.textContent = province.name;

                stateEl.appendChild(option);
            });

        stateEl.disabled = false;
        updateButtonState();
    }

    function pickAddress(features, country, province) {
        const countryCode = country.code.toLowerCase();
        const selectedState = normalize(province?.name);

        let candidates = features.filter(feature => {
            const p = feature.properties || {};

            return normalize(p.countrycode) === countryCode;
        });

        if (selectedState) {
            const matchingStates = candidates.filter(feature => {
                const p = feature.properties || {};
                return normalize(p.state) === selectedState;
            });

            candidates = matchingStates;
        }

        if (!candidates.length) {
            return null;
        }

        const qualityScore = feature => {
            const p = feature.properties || {};
            let score = 0;

            if (p.housenumber) score += 5;
            if (p.street) score += 4;
            if (p.name) score += 2;

            if (p.city || p.town || p.village) score += 2;
            if (p.postcode) score += 1;

            return score;
        };

        candidates.sort(
            (a, b) => qualityScore(b) - qualityScore(a)
        );

        const bestScore = qualityScore(candidates[0]);

        const bestCandidates = candidates.filter(
            feature => qualityScore(feature) === bestScore
        );

        return bestCandidates[
            Math.floor(Math.random() * bestCandidates.length)
        ];
    }

    async function fetchAddress(country, province) {
        const searchParts = [];

        if (province?.name) {
            searchParts.push(province.name);
        }

        searchParts.push(country.name);

        const query = searchParts.join(", ");

        const url = new URL("https://photon.komoot.io/api/");

        url.searchParams.set("q", query);
        url.searchParams.set("limit", "30");
        url.searchParams.set("lang", "en");

        const response = await fetch(url.toString());

        if (!response.ok) {
            throw new Error("Address service is currently unavailable.");
        }

        const data = await response.json();

        const features = data.features || [];

        const selected = pickAddress(
            features,
            country,
            province
        );

        if (!selected) {
            throw new Error(
                "No matching map address found. Try another state or country."
            );
        }

        const p = selected.properties || {};

        const street = p.street || p.name || "";

        let address1 = [p.housenumber, street]
            .filter(Boolean)
            .join(" ")
            .trim();

        if (!address1) {
            address1 = street || p.name || "";
        }

        const city =
            p.city ||
            p.town ||
            p.village ||
            p.municipality ||
            p.county ||
            "";

        if (!address1 || !city) {
            throw new Error(
                "The selected map result does not contain enough address details."
            );
        }

        return {
            address1,
            address2: "",
            city,
            province: province?.name || p.state || "",
            provinceCode: province?.code || "",
            postalCode: p.postcode || "",
            country: country.name,
            countryCode: country.code
        };
    }

    function showAddress(address) {
        resultsEl.innerHTML = "";

        const title = document.createElement("strong");
        title.textContent = "Selected Address";

        const details = document.createElement("div");

        details.textContent = [
            address.address1,
            address.city,
            address.province,
            address.postalCode,
            address.country
        ].filter(Boolean).join(", ");

        resultsEl.append(title, details);
    }

    async function fillCheckout(address) {
        const [tab] = await chrome.tabs.query({
            active: true,
            currentWindow: true
        });

        if (!tab || !tab.id) {
            throw new Error("Could not find the active browser tab.");
        }

        await chrome.scripting.executeScript({
            target: {
                tabId: tab.id
            },
            files: ["content.js"]
        });

        const response = await chrome.tabs.sendMessage(tab.id, {
            type: "SHOPIFY_ADDRESS_AUTOFILL",
            payload: address
        });

        if (!response) {
            throw new Error("No response received from checkout page.");
        }

        if (!response.ok) {
            throw new Error(
                response.error || "Could not fill checkout address."
            );
        }

        return response;
    }

    countryEl.addEventListener("change", () => {
        resultsEl.textContent = "";
        setStatus("");

        populateStates();
        updateButtonState();
    });

    stateEl.addEventListener("change", () => {
        resultsEl.textContent = "";
        setStatus("");

        updateButtonState();
    });

    fillBtn.addEventListener("click", async () => {
        const country = getSelectedCountry();
        const province = getSelectedProvince();

        if (!country) {
            setStatus("Please select a country.", "error");
            return;
        }

        if (
            Array.isArray(country.provinces) &&
            country.provinces.length > 0 &&
            !province
        ) {
            setStatus("Please select a state or province.", "error");
            return;
        }

        fillBtn.disabled = true;
        fillBtn.textContent = "Finding Address...";
        resultsEl.textContent = "";

        try {
            setStatus("Searching for a map address...", "loading");

            const address = await fetchAddress(country, province);

            showAddress(address);

            setStatus("Address found. Filling checkout...", "loading");

            const result = await fillCheckout(address);

            const filled = result.filled || [];
            const missing = result.missing || [];

            if (missing.length) {
                setStatus(
                    "Some fields could not be filled: " +
                    missing.join(", "),
                    "error"
                );
            } else {
                setStatus(
                    "Address autofilled successfully.",
                    "success"
                );
            }

            console.log("Autofill result:", result);

        } catch (error) {
            console.error("Address autofill error:", error);

            setStatus(
                error.message || "Something went wrong.",
                "error"
            );
        } finally {
            fillBtn.textContent = "Find Address & Fill";
            updateButtonState();
        }
    });

    if (!COUNTRIES.length) {
        setStatus(
            "Country data not found. Check shopify_countries.js.",
            "error"
        );
        fillBtn.disabled = true;
        return;
    }

    populateCountries();
    populateStates();
    updateButtonState();
});