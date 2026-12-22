# Adsorption tools (experimental, MS 2023)

Use paths under the MCP work root. Prepare the substrate and isolated molecular guests as separate atomistic XSD files. 3D frameworks are converted to P1 on a copy. Counts refer to the full cell. Check force field coverage, charges and accessible space before running.

## ms_adsorption_locator
{"substrate":"host.xsd","components":[{"inputDocument":"water.xsd","count":2}],"forcefield":"Universal","cycles":3,"cores":1}

## ms_sorption_isotherm
{"substrate":"host.xsd","adsorbate":"water.xsd","forcefield":"Universal","temperatureK":298,"startKPa":0.1,"endKPa":100,"intervals":3,"logScale":true,"cores":1}

These are example inputs, not validated physical parameters. Use component fugacity in kPa. Three intervals give four points. Isotherms require a 3D periodic host. The locator returns the lowest energy structure found in this run, not a guaranteed global minimum.

By default each call only stages copies and a Perl script. Reissue the same arguments with "execute":true for a new detached calculation. Do not submit twice. Call ms_adsorption_status with {"jobId":"..."} to read status after reconnecting. Inspect jobDir on failure or unknown status. Successful jobs return outputDocument (lowest.xsd or loading.std). No live MS calculation has been verified yet.
