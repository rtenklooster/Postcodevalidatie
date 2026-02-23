var GoldhandPostcodeLocking = (function () {
    function getBoolAttribute(formContext, schemaName) {
        var attr = formContext.getAttribute(schemaName);
        if (!attr) {
            return false;
        }
        return attr.getValue() === true;
    }

    function setAddressLockState(formContext) {
        var isValidationEnabled = getBoolAttribute(formContext, "gh_postcodevalidatie");
        var isValidated = getBoolAttribute(formContext, "gh_adresgevalideerd");
        var shouldLock = isValidationEnabled && isValidated;

        var fieldsToLock = [
            "address1_postalcode",
            "address1_line1",
            "address1_line2",
            "address1_line3",
            "address1_city",
            "address1_stateorprovince",
            "address1_country",
            "address1_latitude",
            "address1_longitude"
        ];

        for (var i = 0; i < fieldsToLock.length; i += 1) {
            var control = formContext.getControl(fieldsToLock[i]);
            if (control) {
                control.setDisabled(shouldLock);
            }
        }
    }

    function onLoad(executionContext) {
        var formContext = executionContext.getFormContext();
        var validationAttr = formContext.getAttribute("gh_postcodevalidatie");
        var validatedAttr = formContext.getAttribute("gh_adresgevalideerd");

        if (validationAttr) {
            validationAttr.addOnChange(function () {
                setAddressLockState(formContext);
            });
        }

        if (validatedAttr) {
            validatedAttr.addOnChange(function () {
                setAddressLockState(formContext);
            });
        }

        setAddressLockState(formContext);
    }

    return {
        onLoad: onLoad
    };
})();

function onLoad(executionContext) {
    GoldhandPostcodeLocking.onLoad(executionContext);
}
