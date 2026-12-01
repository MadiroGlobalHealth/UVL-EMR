# Provinces (Odoo `res.country.state`)

Loaded by the `country_states` entry of `../initializer_config.json`. Only `.csv` files here are
read. Odoo ships no province for Burundi, so every province a patient address can hold is listed
here.

## `burundi-provinces-issue995.csv` (#995)

The five provinces of the OpenMRS address hierarchy
(`countries/burundi/configs/openmrs/initializer_config/addresshierarchy/`): Buhumuza, Bujumbura,
Burunga, Butanyerera and Gitega.

The eip-odoo-openmrs bridge sets a customer's province (`state_id`) by searching
`res.country.state` for `name = <the patient's address province>`: the exact text, case and
accents included, and **in every country**, not only Burundi. So:

- a name here must be written exactly as in the address hierarchy;
- no province name may also be a state of another country in Odoo, or the bridge finds two and
  fails on the patient instead of warning;
- a province missing here leaves the customer without a province and logs
  « No state found in odoo matching name: … » on each sync.

`scripts/check-odoo-provinces.groovy` fails the build when a province of the address hierarchy
has no row here.

- `country_id/id` is `base.bi`, Odoo's Burundi.
- `code` must be unique within the country (Odoo refuses a second state with the same country and
  code). The codes are UVL's own three letters; Odoo does not show them to staff.
- The names are plain ASCII, so the file cannot be read in the wrong encoding.

Odoo applies the file once (by checksum). A new province goes in a new row, which changes the
checksum and reloads the file. The bridge rewrites the customer's address with each order it
synchronises, so a customer created before their province existed gets it with their next order.
