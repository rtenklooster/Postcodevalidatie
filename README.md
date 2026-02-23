# AddressValidator PCF

PCF control for validating Dutch addresses using PostcodeApiV2 or PostcodeTech, with optional manual override and direct component configuration.

## Features
- Postcode formatting to 1234 AB (uppercase, single space).
- Debounced lookup (500ms) on postcode/house number changes.
- Optional manual override by disabling validation.
- House number addition parsing (e.g. 6A, 6-kamer2, 6 kamer 2).
- Optional storage of addition in a separate field.
- Provider selection via component input.
- Validation state tracking via a bound TwoOptions field.

## Required Bound Fields
Bind these to your Dataverse columns when adding the component to a form:
- postcode (text)
- huisnummer (text)
- postcodeapiEnabled (two options)
- postcodeGevalideerd (two options)
- straat (text)
- stad (text)

Optional bound fields:
- huisnummerToevoeging (text)
- gemeente (text)
- provincie (text)
- longitude (floating point)
- latitude (floating point)

## Input Properties (Configuration)
- apiKey (text) - API key used for provider calls.
- providerType (enum) - PostcodeApiV2 or PostcodeTech.
- writeAdditionToSeparateField (two options) - if true, addition goes to huisnummerToevoeging; if false, keeps full input in huisnummer.

## House Number Parsing
Examples and result:
- 6A -> number = 6, addition = A
- 6-kamer2 -> number = 6, addition = kamer2
- 6 kamer 2 -> number = 6, addition = kamer 2

Only the numeric part is sent to the API. Addition is stored according to writeAdditionToSeparateField.

## Validation Behavior
- If postcodeapiEnabled = No: no API lookup, manual input allowed.
- If postcodeGevalideerd = No: a lookup is triggered on form load.
- When a valid address is returned: postcodeGevalideerd is set to Yes.
- On postcode or house number change: postcodeGevalideerd is reset to No.

## Local Test
- npm start
- Open https://localhost:8181
- Fill postcode, huisnummer, apiKey, providerType.

## Deploy to Dev
- pac auth create --environment <dev-url>
- pac pcf push --publisher-prefix <prefix> --solution-unique-name <solutionName>

## Deploy to Production
Preferred approach is solution-based ALM (managed solution). If you must push directly:
- pac auth create --environment <prod-url>
- pac solution list (find solution unique name and publisher prefix)
- pac pcf push --environment <prod-url> --publisher-prefix <prefix> --solution-unique-name <solutionName>

Notes:
- pcf push imports an unmanaged temporary solution in the target org.
- For production, consider exporting a managed solution from dev/test and importing into prod.
