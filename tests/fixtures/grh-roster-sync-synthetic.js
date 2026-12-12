// «Bajas y altas desde GRH»: volcado y padrón SINTÉTICOS (ningún valor real).
export const C = n => 'ec000000-0000-4000-8000-' + String(n).padStart(12, '0');
// Volcado sintético con la forma de mysqldump: columnas reales de GRH, valores inventados.
export const DUMP = [
 '-- MySQL dump 10.17  Distrib 10.3.15-MariaDB',
 'CREATE TABLE `legajo` (', '  `CODI_01` int(10) unsigned NOT NULL,', '  `LEGA_12` int(10) unsigned NOT NULL,', '  `SUBR_12` int(10) unsigned DEFAULT NULL,', '  `FING_12` date DEFAULT NULL,', '  `FEGR_12` date DEFAULT NULL,', '  `NOTA_12` varchar(20) DEFAULT NULL,', '  PRIMARY KEY (`CODI_01`,`LEGA_12`)', ') ENGINE=InnoDB DEFAULT CHARSET=latin1;',
 'CREATE TABLE `persona` (', '  `NOMB_12` varchar(40) DEFAULT NULL', ') ENGINE=InnoDB;',
 'INSERT INTO `persona` VALUES (\'PERSONA, SINTETICA\'),(\'OTRA (CON) COMA, Y\');',
 "INSERT INTO `legajo` VALUES (7,1001,NULL,'2015-03-01','2026-11-01','a,b'),(7,1002,NULL,'2015-03-01',NULL,'it\\'s'),(7,1003,NULL,'2015-03-01',NULL,NULL),(7,1004,NULL,'2015-03-01',NULL,''),(7,1005,NULL,'2015-03-01',NULL,NULL),(7,1006,NULL,'2015-03-01','2010-01-01',NULL),(7,1007,NULL,'2016-01-01',NULL,NULL),(8,1001,NULL,'2015-03-01',NULL,NULL);",
 'CREATE TABLE `calculo` (', '  `CODI_01` int(10) unsigned NOT NULL,', '  `PERI_31` int(10) unsigned NOT NULL,', '  `MES_31` int(10) unsigned NOT NULL,', '  `FECA_31` date NOT NULL,', '  `TIPO_31` varchar(1) NOT NULL,', '  `LEGA_12` int(10) unsigned NOT NULL,', '  `IMPO_31` decimal(15,2) DEFAULT NULL,', ') ENGINE=InnoDB DEFAULT CHARSET=latin1;',
 "INSERT INTO `calculo` VALUES (7,24,1,'2024-01-31','M',1002,1.00),(7,26,11,'2026-11-30','M',1002,1.00),(7,25,6,'2025-06-30','M',1004,1.00),(7,26,10,'2026-10-31','M',1005,1.00),(7,26,11,'2026-11-30','M',1007,1.00),(7,26,11,'2026-11-30','A',1003,1.00),(7,27,7,'2027-07-31','M',1002,1.00);",
 "INSERT INTO `calculo` VALUES (7,26,11,'2026-11-30','M',1999,1.00);",
 '-- Dump completed on 2026-11-29 15:00:00', ''].join('\n');
export const ROSTER = {sourceCompanyId: 7, rows: [1001, 1002, 1003, 1004, 1005, 1006, 1008].map(n => ({contractId: C(n), legajo: String(n), employeeName: 'PERSONA SINTETICA ' + n, startDate: '2015-03-01', endDate: null, active: true, open: true, voided: false, pending: n === 1008}))};
