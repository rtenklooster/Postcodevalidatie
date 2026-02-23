import { IInputs, IOutputs } from "./generated/ManifestTypes";
import { createElement } from "react";
import { createRoot, Root } from "react-dom/client";
import { IAddressProvider } from "./IAddressProvider";
import { PostcodeApiV2Provider } from "./PostcodeApiV2";
import { PostcodeTechProvider } from "./PostcodeTechProvider";

type StatusType = "idle" | "loading" | "error" | "success";

export class GoldhandPostcodeAPI implements ComponentFramework.StandardControl<IInputs, IOutputs> {
    private context!: ComponentFramework.Context<IInputs>;
    private notifyOutputChanged!: () => void;
    private root!: Root;
    private postcode = "";
    private huisnummerInput = "";
    private huisnummer = "";
    private huisnummerToevoeging = "";
    private postcodeapiEnabled = true;
    private postcodeGevalideerd = false;
    private writeAdditionToSeparateField = true;
    private straat = "";
    private stad = "";
    private gemeente = "";
    private provincie = "";
    private longitude?: number;
    private latitude?: number;
    private statusMessage = "";
    private statusType: StatusType = "idle";
    private debounceHandle?: number;
    private lookupToken = 0;
    private attemptedLookupKeys = new Set<string>();

    public init(
        context: ComponentFramework.Context<IInputs>,
        notifyOutputChanged: () => void,
        state: ComponentFramework.Dictionary,
        container: HTMLDivElement
    ): void {
        this.context = context;
        this.notifyOutputChanged = notifyOutputChanged;
        this.root = createRoot(container);
        this.syncFromContext(context);
        this.render();
    }

    public updateView(context: ComponentFramework.Context<IInputs>): void {
        this.context = context;
        const changed = this.syncFromContext(context);
        const shouldLookupBecauseNotValidated =
            this.postcodeapiEnabled &&
            !this.postcodeGevalideerd &&
            this.postcode.length > 0 &&
            this.huisnummer.length > 0;

        if (changed || shouldLookupBecauseNotValidated) {
            this.scheduleLookup();
        }

        this.render();
    }

    public getOutputs(): IOutputs {
        const useSeparateAdditionField = this.writeAdditionToSeparateField;

        return {
            postcode: this.postcode,
            huisnummer: useSeparateAdditionField ? this.huisnummer : this.huisnummerInput,
            huisnummerToevoeging: useSeparateAdditionField ? this.huisnummerToevoeging : "",
            postcodeapiEnabled: this.postcodeapiEnabled,
            postcodeGevalideerd: this.postcodeGevalideerd,
            straat: this.straat,
            stad: this.stad,
            gemeente: this.gemeente,
            provincie: this.provincie,
            longitude: this.longitude,
            latitude: this.latitude
        };
    }

    public destroy(): void {
        if (this.debounceHandle !== undefined) {
            window.clearTimeout(this.debounceHandle);
            this.debounceHandle = undefined;
        }

        this.root.unmount();
    }

    private syncFromContext(context: ComponentFramework.Context<IInputs>): boolean {
        const nextPostcode = this.formatPostcode(this.readString(context.parameters.postcode.raw));
        const nextWriteAdditionToSeparateField = context.parameters.writeAdditionToSeparateField.raw ?? true;
        const rawHuisnummer = this.readString(context.parameters.huisnummer.raw);
        const rawHuisnummerToevoeging = this.readString(context.parameters.huisnummerToevoeging.raw);
        const nextHuisnummerInput = this.composeHuisnummerInput(rawHuisnummer, rawHuisnummerToevoeging, nextWriteAdditionToSeparateField);
        const parsedNumber = this.parseHuisnummer(nextHuisnummerInput);
        const nextPostcodeapiEnabled = context.parameters.postcodeapiEnabled.raw ?? true;
        const nextPostcodeGevalideerd = context.parameters.postcodeGevalideerd.raw ?? false;
        const hadChange =
            nextPostcode !== this.postcode ||
            nextHuisnummerInput !== this.huisnummerInput ||
            nextPostcodeapiEnabled !== this.postcodeapiEnabled ||
            nextPostcodeGevalideerd !== this.postcodeGevalideerd ||
            nextWriteAdditionToSeparateField !== this.writeAdditionToSeparateField;

        this.postcode = nextPostcode;
        this.huisnummerInput = nextHuisnummerInput;
        this.huisnummer = parsedNumber.number;
        this.huisnummerToevoeging = parsedNumber.addition;
        this.postcodeapiEnabled = nextPostcodeapiEnabled;
        this.postcodeGevalideerd = nextPostcodeGevalideerd;
        this.writeAdditionToSeparateField = nextWriteAdditionToSeparateField;
        this.straat = this.readString(context.parameters.straat.raw);
        this.stad = this.readString(context.parameters.stad.raw);
        this.gemeente = this.readString(context.parameters.gemeente.raw);
        this.provincie = this.readString(context.parameters.provincie.raw);
        this.longitude = context.parameters.longitude.raw ?? undefined;
        this.latitude = context.parameters.latitude.raw ?? undefined;

        return hadChange;
    }

    private onPostcodeChange = (event: Event): void => {
        const input = event.target as HTMLInputElement;
        const formatted = this.formatPostcode(input.value);

        if (formatted === this.postcode) {
            return;
        }

        this.postcode = formatted;
        this.postcodeGevalideerd = false;
        this.attemptedLookupKeys.clear();
        this.notifyOutputChanged();
        this.scheduleLookup();
        this.render();
    };

    private onHuisnummerChange = (event: Event): void => {
        const input = event.target as HTMLInputElement;
        const value = input.value.trim();

        if (value === this.huisnummerInput) {
            return;
        }

        const parsedNumber = this.parseHuisnummer(value);

        this.huisnummerInput = value;
        this.huisnummer = parsedNumber.number;
        this.huisnummerToevoeging = parsedNumber.addition;
        this.postcodeGevalideerd = false;
        this.attemptedLookupKeys.clear();
        this.notifyOutputChanged();
        this.scheduleLookup();
        this.render();
    };

    private onValidationToggle = (event: Event): void => {
        const input = event.target as HTMLInputElement;
        const nextValue = input.checked;

        if (nextValue === this.postcodeapiEnabled) {
            return;
        }

        this.postcodeapiEnabled = nextValue;
        this.notifyOutputChanged();

        if (this.postcodeapiEnabled) {
            this.attemptedLookupKeys.clear();
            this.scheduleLookup();
        } else {
            this.setIdleStatus("Validatie uitgeschakeld.");
            this.render();
        }
    };

    private scheduleLookup(): void {
        if (this.debounceHandle !== undefined) {
            window.clearTimeout(this.debounceHandle);
            this.debounceHandle = undefined;
        }

        if (!this.postcodeapiEnabled) {
            this.setIdleStatus("Validatie uitgeschakeld.");
            this.render();
            return;
        }

        if (this.postcode.length === 0 || this.huisnummer.length === 0) {
            this.setIdleStatus("");
            return;
        }

        this.debounceHandle = window.setTimeout(() => {
            void this.lookupAddress();
        }, 500);
    }

    private async lookupAddress(): Promise<void> {
        if (!this.postcodeapiEnabled) {
            this.setIdleStatus("Validatie uitgeschakeld.");
            this.render();
            return;
        }

        const compactPostcode = this.postcode.replace(/\s+/g, "");
        const lookupKey = this.createLookupKey(compactPostcode, this.huisnummer);

        if (this.attemptedLookupKeys.has(lookupKey) && !this.postcodeGevalideerd) {
            return;
        }

        if (!/^\d{4}[A-Z]{2}$/.test(compactPostcode) || this.huisnummer.length === 0) {
            this.setIdleStatus("");
            this.render();
            return;
        }

        this.statusType = "loading";
        this.statusMessage = "Adres wordt opgezocht...";
        this.render();

        const providerType = this.context.parameters.providerType.raw ?? "PostcodeApiV2";
        const apiKey = this.readString(this.context.parameters.apiKey.raw);
        const requestToken = ++this.lookupToken;

        if (apiKey.length === 0) {
            this.statusType = "error";
            this.statusMessage = "API key ontbreekt.";
            this.render();
            return;
        }

        try {
            const provider = this.resolveProvider(providerType);
            const result = await provider.lookup(compactPostcode, this.huisnummer, apiKey);

            if (requestToken !== this.lookupToken) {
                return;
            }

            this.attemptedLookupKeys.add(lookupKey);

            if (!result.success) {
                this.clearAddressOutputs();
                this.postcodeGevalideerd = false;
                this.statusType = "error";
                this.statusMessage = "Adres niet gevonden.";
                this.notifyOutputChanged();
                this.render();
                return;
            }

            this.straat = result.street;
            this.stad = result.city;
            this.gemeente = result.municipality;
            this.provincie = result.province;
            this.longitude = result.longitude;
            this.latitude = result.latitude;
            this.postcodeGevalideerd = true;
            this.statusType = "success";
            this.statusMessage = "Adres gevonden.";
            this.notifyOutputChanged();
            this.render();
        } catch {
            if (requestToken !== this.lookupToken) {
                return;
            }

            this.attemptedLookupKeys.add(lookupKey);
            this.postcodeGevalideerd = false;
            this.statusType = "error";
            this.statusMessage = "Adres lookup mislukt.";
            this.notifyOutputChanged();
            this.render();
        }
    }

    private clearAddressOutputs(): void {
        this.straat = "";
        this.stad = "";
        this.gemeente = "";
        this.provincie = "";
        this.longitude = undefined;
        this.latitude = undefined;
    }

    private setIdleStatus(message = ""): void {
        this.statusType = "idle";
        this.statusMessage = message;
    }

    private createLookupKey(postcode: string, houseNumber: string): string {
        return `${postcode}|${houseNumber}`;
    }

    private composeHuisnummerInput(huisnummer: string, toevoeging: string, writeAdditionToSeparateField: boolean): string {
        if (!writeAdditionToSeparateField) {
            return huisnummer;
        }

        if (toevoeging.length === 0) {
            return huisnummer;
        }

        return `${huisnummer} ${toevoeging}`.trim();
    }

    private parseHuisnummer(input: string): { number: string; addition: string } {
        const trimmed = input.trim();

        if (trimmed.length === 0) {
            return { number: "", addition: "" };
        }

        const match = trimmed.match(/^(\d+)\s*[- ]?\s*(.*)$/);
        if (!match) {
            return { number: "", addition: "" };
        }

        return {
            number: match[1],
            addition: match[2].trim()
        };
    }

    private resolveProvider(providerType: string): IAddressProvider {
        if (providerType === "PostcodeTech" || providerType === "PostcodeAi") {
            return new PostcodeTechProvider();
        }

        return new PostcodeApiV2Provider();
    }

    private readString(value: string | null | undefined): string {
        return (value ?? "").trim();
    }

    private formatPostcode(value: string): string {
        const sanitized = value.toUpperCase().replace(/[^0-9A-Z]/g, "");
        const numbers = sanitized.replace(/[^0-9]/g, "").slice(0, 4);
        const letters = sanitized.replace(/[^A-Z]/g, "").slice(0, 2);

        if (letters.length === 0) {
            return numbers;
        }

        if (numbers.length === 4) {
            return `${numbers} ${letters}`;
        }

        return `${numbers}${letters}`;
    }

    private render(): void {
        const statusColor = this.statusType === "error" ? "#a4262c" : "#605e5c";
        const inputStyle = {
            minHeight: "32px",
            width: "100%",
            boxSizing: "border-box" as const,
            padding: "4px 8px",
            border: "1px solid #8a8886",
            borderRadius: "2px",
            backgroundColor: "#ffffff",
            color: "inherit",
            font: "inherit"
        };

        this.root.render(
            createElement(
                "div",
                {
                    style: {
                        display: "flex",
                        flexDirection: "column",
                        gap: "8px",
                        width: "100%",
                        font: "inherit",
                        color: "inherit"
                    }
                },
                createElement(
                    "div",
                    { style: { display: "flex", gap: "8px", flexWrap: "wrap", width: "100%" } },
                    createElement(
                        "div",
                        { style: { flex: "1 1 140px", minWidth: "120px" } },
                        createElement("input", {
                            type: "text",
                            value: this.postcode,
                            placeholder: "1234 AB",
                            onInput: this.onPostcodeChange,
                            style: inputStyle
                        })
                    ),
                    createElement(
                        "div",
                        { style: { flex: "1 1 140px", minWidth: "120px" } },
                        createElement("input", {
                            type: "text",
                            value: this.huisnummerInput,
                            placeholder: "12 of 12A",
                            onInput: this.onHuisnummerChange,
                            style: inputStyle
                        })
                    )
                ),
                createElement(
                    "label",
                    { style: { display: "flex", alignItems: "center", gap: "6px", fontSize: "12px" } },
                    createElement("input", {
                        type: "checkbox",
                        checked: this.postcodeapiEnabled,
                        onChange: this.onValidationToggle
                    }),
                    "Postcodevalidatie aan"
                ),
                this.statusMessage.length > 0
                    ? createElement("div", { style: { color: statusColor, fontSize: "11px" } }, this.statusMessage)
                    : null
            )
        );
    }
}
