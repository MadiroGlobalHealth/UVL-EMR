#!/usr/bin/env groovy
/*
  Fails the build when the normal ranges the vitals header judges by drift from the warnings of
  the nurse follow-up form. Run from sites/mugamba/pom.xml at prepare-package, against the
  assembled configs, so it sees every layer (Ozone, distro, site).

  The vitals header of the patient chart, and the interpretation OpenMRS stores on a reading when
  it is saved, read the concept's reference range for the patient (OpenMRS 2.7+ concept reference
  ranges, `conceptreferencerange/*.csv`, one row per age band). The nurse follow-up form
  (`UVL-IPD-Follow-up-Nurse-Form.json`) warns from its own `warnsWhenExpression` limits. #1003:
  the two disagreed, so the header flagged a respiratory rate of 20 as high and passed an SpO2 of
  97 that the form warned on.

  Checks, for every concept the nurse follow-up form warns on that has rows in
  conceptreferencerange/ (the Reference Application's demo rows are for CIEL uuids UVL does not
  use, and are left out):

  1. Each row has a criteria this check can read: `true`, or the patient's age in whole years
     (`$patient.getAge()`) in a band. OpenMRS refuses every save of the concept when a row's
     criteria is empty, and uses the concept's own range when no row matches, so the rows of a
     concept must cover every age, unknown age included, once.
  2. Normal Low <= Normal High; critical limits outside the normal range; absolute limits present
     and no narrower than the concept's in the OCL exports, as the range's absolute limits refuse
     the entry of a value (the vitals form and the server both enforce them).
  3. The nurse follow-up form's warnings on the concept are the same age bands with the same
     normal limits, and respiratory rate and SpO2 have rows at all. A warning `myValue <= X`
     (or `>= X`) on a whole-number question means the normal range starts at X + 1 (or ends at
     X - 1). A warning the check cannot read fails.
*/

import groovy.io.FileType
import groovy.json.JsonSlurper
import java.util.zip.ZipFile

File configDir = new File(project.build.directory,
        "${project.artifactId}-${project.version}/distro/configs/openmrs/initializer_config")
File rangesDir = new File(configDir, 'conceptreferencerange')
File oclDir = new File(configDir, 'ocl')

if (!rangesDir.isDirectory()) {
    log.info("No concept reference ranges in the build output, nothing to check")
    return
}

List<File> filesIn(File dir, String suffix) {
    List<File> files = []
    if (dir.isDirectory()) {
        dir.eachFileRecurse(FileType.FILES) { if (it.name.endsWith(suffix)) files << it }
    }
    return files.sort { it.path }
}

// Each layer keeps its files in a subfolder of its own (ozone-uvl-mugamba/ for the site).
File nurseForm = filesIn(new File(configDir, 'ampathforms'), '.json').find { it.name == 'UVL-IPD-Follow-up-Nurse-Form.json' }
if (nurseForm == null) {
    throw new IllegalStateException("UVL-IPD-Follow-up-Nurse-Form.json is not in the build output; the vital sign ranges cannot be compared with it")
}

// Minimal RFC 4180 reader: quoted fields may hold commas and doubled quotes.
List<List<String>> readCsv(File file) {
    String text = file.getText('UTF-8')
    if (text.startsWith('﻿')) {
        text = text.substring(1)
    }
    List<List<String>> rows = []
    List<String> row = []
    StringBuilder field = new StringBuilder()
    boolean quoted = false
    int i = 0
    while (i < text.length()) {
        char c = text.charAt(i)
        if (quoted) {
            if (c == '"' as char) {
                if (i + 1 < text.length() && text.charAt(i + 1) == '"' as char) {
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
        } else if (c == ',' as char) {
            row << field.toString()
            field.setLength(0)
        } else if (c == '\n' as char || c == '\r' as char) {
            if (c == '\r' as char && i + 1 < text.length() && text.charAt(i + 1) == '\n' as char) {
                i++
            }
            row << field.toString()
            field.setLength(0)
            if (row.size() > 1 || row[0]) {
                rows << row
            }
            row = []
        } else {
            field.append(c)
        }
        i++
    }
    if (field.length() > 0 || !row.isEmpty()) {
        row << field.toString()
        rows << row
    }
    return rows
}

Double number(String value) {
    value = value?.trim()
    return value ? Double.valueOf(value) : null
}

String show(Double value) {
    return value == null ? '-' : (value == Math.rint(value) ? String.valueOf(value.longValue()) : value.toString())
}

// An age band in whole years, [from, to); to == null means no upper limit.
String band(Integer from, Integer to) {
    if (from == 0 && to == null) {
        return 'every age'
    }
    return to == null ? "${from} years and over" : "${from} to under ${to} years"
}

String normal(Double low, Double high) {
    if (low != null && high != null) {
        return "${show(low)}–${show(high)}"
    }
    return low != null ? "from ${show(low)}" : (high != null ? "up to ${show(high)}" : 'none')
}

String NUM = /(\d+(?:\.\d+)?)/

// Criteria of a range row -> [from, to], or null when the check cannot read it.
List<Integer> criteriaBand(String criteria) {
    // `$patient.getAge()` becomes `AGE` first: a slashy regex would read `$patient` as a variable.
    String c = criteria.trim().replaceAll(/\s+/, ' ').replace('$patient.getAge()', 'AGE')
    def m
    if (c == 'true') {
        return [0, null]
    }
    if ((m = c =~ /^AGE != null && AGE < (\d+)$/)) {
        return [0, m[0][1] as Integer]
    }
    if ((m = c =~ /^AGE != null && AGE >= (\d+) && AGE < (\d+)$/)) {
        return [m[0][1] as Integer, m[0][2] as Integer]
    }
    if ((m = c =~ /^AGE == null \|\| AGE >= (\d+)$/)) {
        return [m[0][1] as Integer, null]
    }
    return null
}

List<String> faults = []
def slurper = new JsonSlurper()

// The absolute limits each OCL export gives a concept, by uuid (lower case).
Map<String, List<Map>> oclAbsolute = [:].withDefault { [] }
filesIn(oclDir, '.zip').each { File zip ->
    new ZipFile(zip).withCloseable { ZipFile zf ->
        zf.entries().findAll { it.name.endsWith('.json') }.each { entry ->
            def export = slurper.parse(zf.getInputStream(entry), 'UTF-8')
            export.concepts?.each { concept ->
                if (concept.external_id && concept.extras != null) {
                    oclAbsolute[concept.external_id.toString().trim().toLowerCase()] << [
                            low : concept.extras.low_absolute == null ? null : (concept.extras.low_absolute as Double),
                            high: concept.extras.hi_absolute == null ? null : (concept.extras.hi_absolute as Double),
                            file: zip.name]
                }
            }
        }
    }
}

// The nurse follow-up form's questions that warn, and their concepts (lower case).
List<Map> questions = []
Closure walk
walk = { node ->
    if (node instanceof Map) {
        String concept = node.questionOptions instanceof Map ? node.questionOptions.concept : null
        if (concept && node.validators?.any { it instanceof Map && it.warnsWhenExpression }) {
            questions << node
        }
        node.values().each { walk(it) }
    } else if (node instanceof List) {
        node.each { walk(it) }
    }
}
walk(slurper.parse(nurseForm, 'UTF-8'))
Set<String> warnedConcepts = questions.collect { it.questionOptions.concept.toString().trim().toLowerCase() } as Set

// The rows of conceptreferencerange/, by concept uuid (lower case).
Map<String, List<Map>> ranges = [:].withDefault { [] }
filesIn(rangesDir, '.csv').each { File csv ->
    List<List<String>> rows = readCsv(csv)
    if (rows.isEmpty()) {
        return
    }
    List<String> header = rows[0]*.trim()
    Closure<String> cell = { List<String> row, String column ->
        int at = header.findIndexOf { it.equalsIgnoreCase(column) }
        return (at >= 0 && at < row.size()) ? row[at].trim() : ''
    }
    rows.drop(1).eachWithIndex { List<String> row, int n ->
        String where = "${csv.name} line ${n + 2}"
        String concept = cell(row, 'Concept Numeric uuid').toLowerCase()
        if (!(concept in warnedConcepts)) {
            return
        }
        String criteria = cell(row, 'Criteria')
        Map r = [where       : where,
                 absoluteLow : number(cell(row, 'Absolute Low')), criticalLow: number(cell(row, 'Critical Low')),
                 normalLow   : number(cell(row, 'Normal Low')), normalHigh: number(cell(row, 'Normal High')),
                 criticalHigh: number(cell(row, 'Critical High')), absoluteHigh: number(cell(row, 'Absolute High'))]
        if (!cell(row, 'Uuid')) {
            faults << "${where}: no Uuid; Initializer would add the row again each time the file changes"
        }
        if (!criteria) {
            faults << "${where}: no Criteria; OpenMRS then refuses every save of concept ${concept}"
            return
        }
        List<Integer> ages = criteriaBand(criteria)
        if (ages == null) {
            faults << ("${where}: criteria « ${criteria} » is not one this check reads (`true`, or an age band " +
                    "on \$patient.getAge() as in the other rows); write it that way or extend scripts/check-vital-ranges.groovy")
            return
        }
        r.from = ages[0]
        r.to = ages[1]
        if (r.normalLow != null && r.normalHigh != null && r.normalLow > r.normalHigh) {
            faults << "${where}: Normal Low ${show(r.normalLow)} is above Normal High ${show(r.normalHigh)}"
        }
        if (r.criticalLow != null && r.normalLow != null && r.criticalLow >= r.normalLow) {
            faults << "${where}: Critical Low ${show(r.criticalLow)} is not below Normal Low ${show(r.normalLow)}"
        }
        if (r.criticalHigh != null && r.normalHigh != null && r.criticalHigh <= r.normalHigh) {
            faults << "${where}: Critical High ${show(r.criticalHigh)} is not above Normal High ${show(r.normalHigh)}"
        }
        if (r.absoluteLow == null || r.absoluteHigh == null) {
            faults << "${where}: Absolute Low and Absolute High are required, copy them from the concept"
        }
        oclAbsolute[concept].each { Map ocl ->
            if ((ocl.low != null && (r.absoluteLow == null || r.absoluteLow > ocl.low)) ||
                    (ocl.high != null && (r.absoluteHigh == null || r.absoluteHigh < ocl.high))) {
                faults << ("${where}: absolute ${show(r.absoluteLow)}–${show(r.absoluteHigh)} is narrower than the " +
                        "concept's ${show(ocl.low)}–${show(ocl.high)} in ${ocl.file}; a value the concept accepts would be refused")
            }
        }
        ranges[concept] << r
    }
}

// Check 1: the rows of each concept cover every age once.
ranges.each { String concept, List<Map> rows ->
    List<Map> sorted = rows.sort(false) { it.from }
    Integer next = 0
    sorted.each { Map r ->
        if (next == null || r.from != next) {
            faults << ("concept ${concept}: ${r.where} starts at ${r.from} years where the previous band ends at " +
                    "${next == null ? 'no limit' : next}; the bands must follow each other without gap or overlap")
        }
        next = r.to
    }
    if (next != null) {
        faults << "concept ${concept}: no row for ${next} years and over (nor for an unknown age)"
    }
}

// Check 3: the nurse follow-up form warns at the same limits.
int compared = 0
// The questions the header must judge as the form does (#1003). Blood pressure is not yet: the
// header keeps the concepts' ranges there until the product owner decides.
['respiratoryRate', 'oxygenSaturation'].each { String id ->
    def question = questions.find { it.id == id }
    if (question == null) {
        faults << "${nurseForm.name} has no warning on `${id}`; update scripts/check-vital-ranges.groovy with the form"
    } else if (!ranges.containsKey(question.questionOptions.concept.toString().trim().toLowerCase())) {
        faults << ("conceptreferencerange/ has no row for the concept of ${nurseForm.name} `${id}` " +
                "(${question.questionOptions.concept}); the vitals header would judge it by the concept's own range")
    }
}
questions.findAll { ranges.containsKey(it.questionOptions.concept.toString().toLowerCase()) }.each { question ->
    String concept = question.questionOptions.concept.toString().toLowerCase()
    boolean whole = question.questionOptions.disallowDecimals == true
    List<Map> bands = []
    question.validators.findAll { it.warnsWhenExpression }.each { validator ->
        String expression = validator.warnsWhenExpression.toString().trim().replaceAll(/\s+/, ' ')
        String rest = expression.replaceFirst(/^!isEmpty\(myValue\) && /, '')
        Integer from = 0
        Integer to = null
        def m
        if ((m = rest =~ /^age < (\d+) && (.*)$/)) {
            to = m[0][1] as Integer
            rest = m[0][2]
        } else if ((m = rest =~ /^age >= (\d+) && age < (\d+) && (.*)$/)) {
            from = m[0][1] as Integer
            to = m[0][2] as Integer
            rest = m[0][3]
        } else if ((m = rest =~ /^!\(age < (\d+)\) && (.*)$/)) {
            from = m[0][1] as Integer
            rest = m[0][2]
        }
        Double low = null
        Double high = null
        if ((m = rest =~ /^\(myValue < ${NUM} \|\| myValue > ${NUM}\)$/)) {
            low = m[0][1] as Double
            high = m[0][2] as Double
        } else if ((m = rest =~ /^\(myValue < ${NUM} \|\| myValue >= ${NUM}\)$/) && whole) {
            low = m[0][1] as Double
            high = (m[0][2] as Double) - 1
        } else if ((m = rest =~ /^myValue < ${NUM}$/)) {
            low = m[0][1] as Double
        } else if ((m = rest =~ /^myValue <= ${NUM}$/) && whole) {
            low = (m[0][1] as Double) + 1
        } else if ((m = rest =~ /^myValue > ${NUM}$/)) {
            high = m[0][1] as Double
        } else if ((m = rest =~ /^myValue >= ${NUM}$/) && whole) {
            high = (m[0][1] as Double) - 1
        } else {
            faults << ("${nurseForm.name} `${question.id}`: warning « ${expression} » is not one this check reads; " +
                    "write it as the other warnings are or extend scripts/check-vital-ranges.groovy")
            return
        }
        bands << [from: from, to: to, low: low, high: high]
    }
    bands.each { Map b ->
        compared++
        Map r = ranges[concept].find { it.from == b.from && it.to == b.to }
        if (r == null) {
            faults << ("${nurseForm.name} `${question.id}` warns for ${band(b.from, b.to)}, but conceptreferencerange/ " +
                    "has no row for that band of concept ${concept}; the vitals header would judge it differently")
        } else if (r.normalLow != b.low || r.normalHigh != b.high) {
            faults << ("${nurseForm.name} `${question.id}`, ${band(b.from, b.to)}: the form's normal range is " +
                    "${normal(b.low, b.high)}, ${r.where} says ${normal(r.normalLow, r.normalHigh)}; " +
                    "change both together")
        }
    }
    ranges[concept].findAll { r -> !bands.any { it.from == r.from && it.to == r.to } }.each { r ->
        faults << ("${r.where}: band ${band(r.from, r.to)} has no matching warning in ${nurseForm.name} " +
                "`${question.id}`; change both together")
    }
}

if (faults) {
    throw new IllegalStateException("Vital sign ranges out of step with the nurse follow-up form (#1003):\n  - " +
            faults.join('\n  - '))
}
log.info("Vital sign ranges OK: ${ranges.values().sum { it.size() } ?: 0} rows for ${ranges.size()} concepts, " +
        "${compared} warnings of ${nurseForm.name} compared")
