#!/usr/bin/env groovy
/*
  Fails the build when a province of the OpenMRS address hierarchy has no Odoo province
  (`res.country.state`) of the same name. Run from sites/mugamba/pom.xml at prepare-package,
  against the assembled configs, so it sees every layer (Ozone, distro, country, site).

  The eip-odoo-openmrs bridge sets a customer's province by searching `res.country.state` for
  the exact name of the patient's address province. A name Odoo does not hold leaves the
  customer without a province and logs a warning on every sync (#995: « Burunga »).

  Checks:

  1. Every STATE_PROVINCE of the address hierarchy file is the name of a row of
     odoo/initializer_config/country_states/*.csv, same case and accents.
  2. Each id appears once; each (country, code) pair appears once, as Odoo requires; each name
     appears once, since the bridge searches names in every country and fails on two.
  3. No file starts with a byte order mark.
*/

import groovy.xml.XmlSlurper

File configsDir = new File(project.build.directory,
        "${project.artifactId}-${project.version}/distro/configs")
File addressDir = new File(configsDir, 'openmrs/initializer_config/addresshierarchy')
File statesDir = new File(configsDir, 'odoo/initializer_config/country_states')
File addressConfig = new File(addressDir, 'addressConfiguration.xml')

if (!addressConfig.isFile()) {
    log.info("No address hierarchy configuration in the build output, nothing to check")
    return
}

List<String> faults = []

// Splits one CSV line, honouring double-quoted fields and "" escapes.
List<String> splitCsvLine(String line, char delimiter) {
    List<String> fields = []
    StringBuilder field = new StringBuilder()
    boolean quoted = false
    for (int i = 0; i < line.length(); i++) {
        char c = line.charAt(i)
        if (quoted) {
            if (c == '"' as char) {
                if (i + 1 < line.length() && line.charAt(i + 1) == '"' as char) {
                    field.append('"')
                    i++
                } else {
                    quoted = false
                }
            } else {
                field.append(c)
            }
        } else if (c == '"' as char) {
            quoted = true
        } else if (c == delimiter) {
            fields << field.toString()
            field.setLength(0)
        } else {
            field.append(c)
        }
    }
    fields << field.toString()
    return fields
}

String stripBom(String text) {
    return text.startsWith('﻿') ? text.substring(1) : text
}

// The province is the column of STATE_PROVINCE among the address components.
def config = new XmlSlurper().parse(addressConfig)
List<String> fields = config.addressComponents.addressComponent.collect { it.field.text().trim() }
int provinceCol = fields.indexOf('STATE_PROVINCE')
if (provinceCol < 0) {
    log.info("The address hierarchy has no STATE_PROVINCE, nothing to check")
    return
}
String delimiter = config.addressHierarchyFile.entryDelimiter.text() ?: ','
String idDelimiter = config.addressHierarchyFile.identifierDelimiter.text()
File hierarchyFile = new File(addressDir, config.addressHierarchyFile.filename.text().trim())
if (!hierarchyFile.isFile()) {
    throw new IllegalStateException("Address hierarchy file not found: ${hierarchyFile}")
}

Set<String> provinces = new TreeSet<>()
stripBom(hierarchyFile.getText('UTF-8')).readLines().findAll { it.trim() }.each { line ->
    List<String> entry = splitCsvLine(line, delimiter.charAt(0))
    if (entry.size() > provinceCol) {
        String name = entry[provinceCol]
        if (idDelimiter && name.contains(idDelimiter)) {
            name = name.substring(0, name.indexOf(idDelimiter))
        }
        if (name.trim()) {
            provinces << name.trim()
        }
    }
}

Map<String, String> stateNames = [:]   // name -> file
Set<String> ids = []
Set<String> countryCodes = []
if (statesDir.isDirectory()) {
    statesDir.listFiles().findAll { it.name.toLowerCase().endsWith('.csv') }.sort { it.name }.each { f ->
        String text = f.getText('UTF-8')
        if (text.startsWith('﻿')) {
            faults << "${f.name}: starts with a byte order mark"
            text = text.substring(1)
        }
        List<String> lines = text.readLines().findAll { it.trim() }
        if (lines.isEmpty()) {
            return
        }
        List<String> header = splitCsvLine(lines[0], ',' as char).collect { it.trim() }
        int idCol = header.indexOf('id')
        int nameCol = header.indexOf('name')
        int codeCol = header.indexOf('code')
        int countryCol = header.indexOf('country_id/id')
        if ([idCol, nameCol, codeCol, countryCol].any { it < 0 }) {
            faults << "${f.name}: the columns must include id, name, code and country_id/id"
            return
        }
        lines.drop(1).eachWithIndex { line, i ->
            List<String> row = splitCsvLine(line, ',' as char)
            String where = "${f.name} row ${i + 2}"
            String id = row[idCol]
            String name = row[nameCol]
            String key = "${row[countryCol]}/${row[codeCol]}"
            if (!ids.add(id)) {
                faults << "${where}: id ${id} appears twice"
            }
            if (!countryCodes.add(key)) {
                faults << "${where}: code ${row[codeCol]} appears twice for ${row[countryCol]}"
            }
            if (stateNames.containsKey(name)) {
                faults << "${where}: name « ${name} » is also in ${stateNames[name]}"
            } else {
                stateNames[name] = f.name
            }
        }
    }
}

provinces.findAll { !stateNames.containsKey(it) }.each {
    faults << "province « ${it} » of ${hierarchyFile.name} has no row in odoo/initializer_config/country_states/"
}

if (faults) {
    faults.each { log.error(it) }
    throw new IllegalStateException("${faults.size()} Odoo province fault(s), see above")
}
log.info("Odoo provinces: all ${provinces.size()} provinces of the address hierarchy are in Odoo")
