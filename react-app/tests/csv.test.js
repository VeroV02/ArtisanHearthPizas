import test from 'node:test'
import assert from 'node:assert/strict'
import { toCsv } from '../src/utils/csv.js'

test('quotes separators and embedded quotes in CSV cells', () => {
  assert.equal(toCsv(['Nombre'], [['Pizza, "especial"']]), '"Nombre"\r\n"Pizza, ""especial"""')
})

test('neutralizes spreadsheet formulas in exported data', () => {
  assert.equal(toCsv(['Dato'], [['=1+1'], [' @SUM(A1:A2)']]), '"Dato"\r\n"\'=1+1"\r\n"\' @SUM(A1:A2)"')
})
