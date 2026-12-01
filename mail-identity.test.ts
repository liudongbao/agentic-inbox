import assert from "node:assert/strict";
import test from "node:test";
import { addressList, correspondenceAddresses } from "./shared/mail-identity";

test("full addresses distinguish matching local parts and preserve plus suffixes",()=>{
 assert.equal(addressList('contact@one.example, contact@two.example, CONTACT@one.example, a+tag@example.net'), 'contact@one.example, contact@two.example, a+tag@example.net');
});
test("quoted display names cannot split a real mailbox",()=>{
 assert.equal(addressList('"Doe, Alice" <alice@example.net>, Bob <bob@example.org>'),'alice@example.net, bob@example.org');
});
test("outgoing lists identify recipients and inbound lists identify full external participants",()=>{
 const row={sender:'contact@site.example',recipient:'customer@example.net',participants:'contact@site.example, customer@example.net',folder_id:'sent'};
 assert.equal(correspondenceAddresses(row,'contact@site.example'),'customer@example.net');
 assert.equal(correspondenceAddresses({...row,folder_id:'draft'},'contact@site.example'),'customer@example.net');
 assert.equal(correspondenceAddresses({...row,folder_id:'inbox'},'contact@site.example'),'customer@example.net');
 assert.equal(correspondenceAddresses({...row,participants:undefined,sender:'Other <contact@other.example>',folder_id:'inbox'},'contact@site.example'),'contact@other.example');
});
test("empty recipient and legacy rows have an honest fallback",()=>{
 assert.equal(correspondenceAddresses({sender:'sender@example.net',recipient:'',folder_id:'draft'}),'sender@example.net');
 assert.equal(addressList(''), '');
});
