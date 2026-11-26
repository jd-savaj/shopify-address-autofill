(() => {
    if (window.__shopifyAddressAutofillInstalled) return;

    window.__shopifyAddressAutofillInstalled = true;

    const sleep = ms =>
        new Promise(resolve => setTimeout(resolve, ms));

    const normalize = value => String(value || "")
        .normalize("NFD")
        .replace(/[\u0300-\u036f]/g, "")
        .toLowerCase()
        .replace(/[_-]+/g, " ")
        .replace(/\s+/g, " ")
        .trim();

    function findSelect(name) {
        return document.querySelector(`select[name="${name}"]`);
    }

    function findInput(patterns) {
        const elements = [
            ...document.querySelectorAll("input, textarea")
        ];

        return elements.find(el => {
            if (el.disabled || el.readOnly) return false;

            const text = normalize([
                el.name,
                el.id,
                el.getAttribute("autocomplete"),
                el.getAttribute("placeholder"),
                el.getAttribute("aria-label")
            ].join(" "));

            return patterns.some(pattern => pattern.test(text));
        }) || null;
    }

    function dispatchEvents(element) {
        element.dispatchEvent(new Event("input", {
            bubbles: true,
            composed: true
        }));

        element.dispatchEvent(new Event("change", {
            bubbles: true,
            composed: true
        }));

        element.dispatchEvent(new Event("blur", {
            bubbles: true,
            composed: true
        }));
    }

    function setInputValue(element, value) {
        if (!element || !value) return false;

        const prototype = element.tagName === "TEXTAREA"
            ? HTMLTextAreaElement.prototype
            : HTMLInputElement.prototype;

        const setter = Object.getOwnPropertyDescriptor(
            prototype,
            "value"
        )?.set;

        if (setter) {
            setter.call(element, String(value));
        } else {
            element.value = String(value);
        }

        dispatchEvents(element);

        return true;
    }

    function findOption(select, values) {
        if (!select) return null;

        const targets = values
            .filter(Boolean)
            .map(normalize);

        return [...select.options].find(option => {
            const text = normalize(option.textContent);
            const value = normalize(option.value);

            return targets.some(target =>
                target === text || target === value
            );
        }) || null;
    }

    function setSelectValue(select, values) {
        if (!select) return false;

        const option = findOption(select, values);

        if (!option) {
            console.warn(
                "Autofill: Option not found",
                values,
                [...select.options].map(o => ({
                    name: o.textContent.trim(),
                    value: o.value
                }))
            );

            return false;
        }

        const setter = Object.getOwnPropertyDescriptor(
            HTMLSelectElement.prototype,
            "value"
        )?.set;

        if (setter) {
            setter.call(select, option.value);
        } else {
            select.value = option.value;
        }

        dispatchEvents(select);

        console.log(
            "Autofill selected:",
            option.textContent.trim(),
            option.value
        );

        return true;
    }

    async function waitForStateOption(stateName, stateCode) {
        const start = Date.now();

        while (Date.now() - start < 10000) {
            const stateSelect = findSelect("zone");

            if (stateSelect && !stateSelect.disabled) {
                const option = findOption(
                    stateSelect,
                    [stateCode, stateName]
                );

                if (option) {
                    return stateSelect;
                }
            }

            await sleep(300);
        }

        return null;
    }

    async function fill(payload) {
        const filled = [];
        const missing = [];

        // STEP 1: Country
        const countrySelect = findSelect("countryCode");

        if (countrySelect) {
            const countrySuccess = setSelectValue(
                countrySelect,
                [payload.countryCode, payload.country]
            );

            if (countrySuccess) {
                filled.push("country");
            } else {
                missing.push("country");
            }
        } else {
            missing.push("country");
        }

        // STEP 2: State / Province
        if (payload.province) {
            await sleep(800);

            const stateSelect = await waitForStateOption(
                payload.province,
                payload.provinceCode
            );

            if (stateSelect) {
                const stateSuccess = setSelectValue(
                    stateSelect,
                    [payload.provinceCode, payload.province]
                );

                if (stateSuccess) {
                    filled.push("province");
                } else {
                    missing.push("province");
                }
            } else {
                missing.push("province");
            }
        }

        // STEP 3: Address fields
        const fields = [
            {
                key: "address1",
                value: payload.address1,
                patterns: [
                    /address1/,
                    /address line 1/,
                    /address-line1/,
                    /street address/
                ],
                required: true
            },
            {
                key: "address2",
                value: payload.address2,
                patterns: [
                    /address2/,
                    /address line 2/,
                    /address-line2/,
                    /apartment/,
                    /suite/
                ],
                required: false
            },
            {
                key: "city",
                value: payload.city,
                patterns: [
                    /\bcity\b/,
                    /\btown\b/,
                    /locality/
                ],
                required: true
            },
            {
                key: "postalCode",
                value: payload.postalCode,
                patterns: [
                    /postal/,
                    /\bzip\b/
                ],
                required: false
            }
        ];

        for (const field of fields) {
            if (!field.value) continue;

            const element = findInput(field.patterns);

            if (element && setInputValue(element, field.value)) {
                filled.push(field.key);
            } else if (field.required) {
                missing.push(field.key);
            }
        }

        return {
            ok: true,
            filled,
            missing
        };
    }

    chrome.runtime.onMessage.addListener(
        (message, sender, sendResponse) => {
            if (message?.type !== "SHOPIFY_ADDRESS_AUTOFILL") {
                return;
            }

            const isCheckout =
                location.pathname.toLowerCase().includes("/checkouts") ||
                !!document.querySelector(
                    'select[name="countryCode"], input[autocomplete="shipping address-line1"], input[autocomplete="billing address-line1"]'
                );

            if (!isCheckout) {
                sendResponse({
                    ok: false,
                    error: "Please open Shopify checkout address page first."
                });

                return true;
            }

            fill(message.payload || {})
                .then(result => sendResponse(result))
                .catch(error => {
                    console.error("Autofill error:", error);

                    sendResponse({
                        ok: false,
                        error: error.message || "Autofill failed."
                    });
                });

            return true;
        }
    );
})();