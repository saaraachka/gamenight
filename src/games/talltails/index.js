import rules from './rules.js';
import { createPhoneView } from './phone.js';
import { createTableView } from './table.js';
import { howTo } from './howto.js';
import './talltails.css';

export default { ...rules, howTo, createPhoneView, createTableView };
