export interface CorporateEmployeeSeed {
  empNo: string;
  nameTh: string;
  department: string;
  division: string;
  position: string;
  role: string;
  email?: string;
}

export const CORPORATE_EMPLOYEES: CorporateEmployeeSeed[] = [
  { empNo: 'SAT0009', nameTh: 'นางสาวดวงรัตน์ ธนชัยวงศ์นาถ (Miss Duangrat Thanachaiwongnart)', department: 'Administration', division: 'HR/GA', position: 'Senior Officer', role: 'hr', email: 'duangrat.t@suminoaapico.com' },
  { empNo: 'SAT0011', nameTh: 'นางสาวฐิตาภรณ์ เจริญวงศ์ (Miss Thitaporn Jareonwonsg)', department: 'PC&L', division: 'PC&L', position: 'Assistant Manager', role: 'dept_head', email: 'thitaporn.j@suminoaapico.com' },
  { empNo: 'SAT0012', nameTh: 'นายอัฐพล สดกลาง', department: 'Production', division: 'Press', position: 'Leader Kaizen', role: 'employee' },
  { empNo: 'SAT0015', nameTh: 'นางสาวมณทา ยาวิชัย (Miss Montha Yawichai)', department: 'Production', division: 'Production Office', position: 'Staff', role: 'employee', email: 'sat_production@suminoaapico.com' },
  { empNo: 'SAT0016', nameTh: 'นายเอกรินทร์ สุธรรมรักษ์ (Mr. Akekarin Suthammaruk)', department: 'QA/QC', division: 'QA', position: 'Supervisor', role: 'manager', email: 'akkerin.s@suminoaapico.com' },
  { empNo: 'SAT0020', nameTh: 'นายสมาน บูชาธรรม', department: 'Production', division: 'Die Maintenance', position: 'Leader', role: 'employee' },
  { empNo: 'SAT0047', nameTh: 'นางสาวนัฐวรรณ ศรีทองอนันต์ (Miss Nattawan Srithonganan)', department: 'Production', division: 'Assembly', position: 'Leader', role: 'employee', email: 'nattawan.suminoaapico@gmail.com' },
  { empNo: 'SAT0049', nameTh: 'นางสาวสินจัย มูลศรีนวล', department: 'Production', division: 'Spring', position: 'Operator', role: 'employee' },
  { empNo: 'SAT0053', nameTh: 'นางสาวกชพร บุญทับ', department: 'Production', division: 'Spring', position: 'Sub Leader', role: 'employee' },
  { empNo: 'SAT0054', nameTh: 'นางสาวน้ำตาล กุลไธสง', department: 'Production', division: 'Spring', position: 'Leader', role: 'employee' },
  { empNo: 'SAT0059', nameTh: 'นายประยูร เพชรบุตรสาลี', department: 'Administration', division: 'HR/GA', position: 'Driver', role: 'employee' },
  { empNo: 'SAT0060', nameTh: 'นายจำเนียร วงษ์ชัยเพ็ง', department: 'Production', division: 'Press', position: 'Sub Leader', role: 'employee' },
  { empNo: 'SAT0066', nameTh: 'นางสาวสุบงกช ศรีทะวงษ์', department: 'Production', division: 'Assembly', position: 'Operator', role: 'employee' },
  { empNo: 'SAT0067', nameTh: 'นางสาวลำแพน แสนกล้า', department: 'Production', division: 'Assembly', position: 'Operator', role: 'employee' },
  { empNo: 'SAT0079', nameTh: 'เจ้าหน้าที่แผนก PC&L (PC&L Center)', department: 'PC&L', division: 'PC&L', position: 'Staff', role: 'employee', email: 'pclcenter@hotmail.com' },
  { empNo: 'SAT0082', nameTh: 'นายสุทิน นาคีสังข์', department: 'Production', division: 'Press', position: 'Operator', role: 'employee' },
  { empNo: 'SAT0085', nameTh: 'นายเอกภพ เพ็ชรสุริยา (Mr. Ekkaphop Phetsuriya)', department: 'Production', division: 'Production Office', position: 'Assistant Manager', role: 'dept_head', email: 'ekkaphop.p@suminoaapico.com' },
  { empNo: 'SAT0087', nameTh: 'นายพัฒนา มองเพ็ชร', department: 'Production', division: 'Press', position: 'Operator', role: 'employee' },
  { empNo: 'SAT0089', nameTh: 'นางสาวอาภัสรา ทุนมี', department: 'Production', division: 'Assembly', position: 'Operator', role: 'employee' },
  { empNo: 'SAT0095', nameTh: 'นางสาวพนิดา พุทธา', department: 'Production', division: 'Spring', position: 'Operator', role: 'employee' },
  { empNo: 'SAT0106', nameTh: 'นายศุภชัย คำงาม (Mr. Supachai Kumngam)', department: 'Production', division: 'Factory Maintenance', position: 'Leader (Factory Maintenance)', role: 'employee', email: 'supachai.suminoaapico@gmail.com' },
  { empNo: 'SAT0107', nameTh: 'นางสาวจิราวรรณ อินทอง (Miss Jirawan Inthong)', department: 'QA/QC', division: 'QC', position: 'Leader', role: 'manager', email: 'jirawan.i@suminoaapico.com' },
  { empNo: 'SAT0113', nameTh: 'นางสาวศรีวรรณ กล่อมลาบ', department: 'Production', division: 'Assembly', position: 'Operator', role: 'employee' },
  { empNo: 'SAT0124', nameTh: 'นายกฤษฎา ผลาผล', department: 'Production', division: 'Spring', position: 'Operator', role: 'employee' },
  { empNo: 'SAT0132', nameTh: 'นายวสันต์ โคตรลือชา', department: 'Production', division: 'Press', position: 'Operator', role: 'employee' },
  { empNo: 'SAT0137', nameTh: 'นายชนานันท์ สืบชาติ', department: 'QA/QC', division: 'QC', position: 'Sub Leader', role: 'employee' },
  { empNo: 'SAT0142', nameTh: 'นางสาวสุภัสศร ต้นสุข', department: 'Production', division: 'Spring', position: 'Operator', role: 'employee' },
  { empNo: 'SAT0145', nameTh: 'นายเกียรติศักดิ์ สุวรรณมงคล', department: 'Production', division: 'Factory Maintenance', position: 'Staff', role: 'employee' },
  { empNo: 'SAT0153', nameTh: 'นายประวิทย์ สาธรรมชัย', department: 'Production', division: 'Spring', position: 'Technician', role: 'employee' },
  { empNo: 'SAT0155', nameTh: 'นางสาววิจิตรา ธนุการ', department: 'Production', division: 'Spring', position: 'Operator', role: 'employee' },
  { empNo: 'SAT0162', nameTh: 'นางสาวพลอยไพลิน กุจนา', department: 'Production', division: 'Assembly', position: 'Operator', role: 'employee' },
  { empNo: 'SAT0163', nameTh: 'นางสาวนฤมล อุทัยวัฒน์ (Miss Naruemon Uthaiwat)', department: 'Production', division: 'Production Office', position: 'Staff', role: 'employee', email: 'spring.suminoaapico@hotmail.com' },
  { empNo: 'SAT0164', nameTh: 'นางสาววาสนา ฝีมือสาร (Miss Wassana Feemusarm)', department: 'Production', division: 'Production Office', position: 'Senior Officer', role: 'manager', email: 'wassana.f@suminoaapico.com' },
  { empNo: 'SAT0182', nameTh: 'นางสาวธนาพร บุดดา', department: 'Production', division: 'Spring', position: 'Operator', role: 'employee' },
  { empNo: 'SAT0189', nameTh: 'นายณัฐพงศ์ เก่าราชการ', department: 'Production', division: 'Press', position: 'Operator', role: 'employee' },
  { empNo: 'SAT0192', nameTh: 'นายพูนศักดิ์ วิเศษลักษณ์', department: 'Production', division: 'Spring', position: 'Operator', role: 'employee' },
  { empNo: 'SAT0196', nameTh: 'นายกฤษฎา กาสา', department: 'Production', division: 'Press', position: 'Operator', role: 'employee' },
  { empNo: 'SAT0197', nameTh: 'นางอรวรรณ แช่กลาง', department: 'Production', division: 'Press', position: 'Operator', role: 'employee' },
  { empNo: 'SAT0202', nameTh: 'นางสาวนารีรัตน์ กะหะกะษิต', department: 'Production', division: 'Production Office', position: 'Staff', role: 'employee' },
  { empNo: 'SAT0204', nameTh: 'นายสำรวย อินทร์กลาง', department: 'Production', division: 'Press', position: 'Sub Leader', role: 'employee' },
  { empNo: 'SAT0214', nameTh: 'นางสาวเบ็ญจวรรณ ทิดชาติ (Miss Benjawan Tidchat)', department: 'Administration', division: 'HR/GA', position: 'Assistant Manager', role: 'dept_head', email: 'benjawan.t@suminoaapico.com' },
  { empNo: 'SAT0217', nameTh: 'QC Center (แผนก QA/QC)', department: 'QA/QC', division: 'QC', position: 'Sub Leader', role: 'employee', email: 'sat_qaqc@suminoaapico.com' },
  { empNo: 'SAT0224', nameTh: 'นายรุ่งโรจน์ ดวงพร', department: 'Production', division: 'Spring', position: 'Operator', role: 'employee' },
  { empNo: 'SAT0247', nameTh: 'นายธนวุฒิ พัวทวีพงศ์ (Mr. Thanawuth Phuathaveephong)', department: 'Sales / Purchasing / PE', division: 'Sales / Purchasing / PE', position: 'Assistant Manager', role: 'dept_head', email: 'thanawuth.p@suminoaapico.com' },
  { empNo: 'SAT0257', nameTh: 'นางสาวรุ่งทิวา รสโสดา (Miss Rungtiwa Rossoda)', department: 'QA/QC', division: 'QA', position: 'Staff', role: 'employee', email: 'qaqc-sat@outlook.com' },
  { empNo: 'SAT0260', nameTh: 'นางสาวช่อลัดดา มงคลเกตุ (Miss Chualadda Mongkholgeat)', department: 'Production', division: 'Production Office', position: 'Staff', role: 'employee', email: 'chualadda_M@hotmail.com' },
  { empNo: 'SAT0270', nameTh: 'นายปิยะพงษ์ บุดดาซุย', department: 'Production', division: 'Die Maintenance', position: 'Sub Leader', role: 'employee' },
  { empNo: 'SAT0284', nameTh: 'นายอิสระพงศ์ วังสันต์', department: 'PC&L', division: 'PC&L', position: 'Sub Leader', role: 'employee' },
  { empNo: 'SAT0288', nameTh: 'นางสาวปิยะรัตน์ บรรลุสุข / วรินทร์ลดา สืบสอน (Miss Piyarat Banloosook)', department: 'PC&L', division: 'PC&L', position: 'Sub Leader', role: 'employee', email: 'pcl3.sat@suminoaapico.com' },
  { empNo: 'SAT0290', nameTh: 'นายจรัญ ทิดชาติ', department: 'Production', division: 'Die Maintenance', position: 'Sub Leader', role: 'employee' },
  { empNo: 'SAT0299', nameTh: 'นางสาวเพชรจนา สินปักษา', department: 'Production', division: 'Spring', position: 'Operator', role: 'employee' },
  { empNo: 'SAT0312', nameTh: 'นางสาวกฤษณา โอรักษ์ (Miss Kitsana Aorak)', department: 'Accounting', division: 'Accounting/Finance', position: 'Senior Officer', role: 'manager', email: 'kitsana.a@suminoaapico.com' },
  { empNo: 'SAT0322', nameTh: 'นายพิสิทธิ์ นันทบุตร', department: 'QA/QC', division: 'QC', position: 'Sub Leader', role: 'employee' },
  { empNo: 'SAT0323', nameTh: 'ส.อ. ทินกร วิหาร', department: 'QA/QC', division: 'QC', position: 'Operator', role: 'employee' },
  { empNo: 'SAT0324', nameTh: 'นางสาวกรรณภรรท สิงห์คำ', department: 'QA/QC', division: 'QA', position: 'Staff', role: 'employee' },
  { empNo: 'SAT0325', nameTh: 'นางสาวเย็นฤดี บัวพร (Miss Yenrudee Buaphorn)', department: 'QA/QC', division: 'QMS', position: 'Officer (DCC)', role: 'employee', email: 'yenrude.b@suminoaapico.com' },
  { empNo: 'SAT0337', nameTh: 'นายประสิทธิ์ งามตรง', department: 'Production', division: 'Precision Processing', position: 'Sub Leader', role: 'employee' },
  { empNo: 'SAT0341', nameTh: 'นางสาวธิติรัตน์ อังกาพย์', department: 'QA/QC', division: 'QC', position: 'Operator', role: 'employee' },
  { empNo: 'SAT0342', nameTh: 'นางสาวกาญจนา ซินสีหา', department: 'QA/QC', division: 'QC', position: 'Operator', role: 'employee' },
  { empNo: 'SAT0345', nameTh: 'นายนฤดล  งอกนาวัง', department: 'Production', division: 'Assembly', position: 'Operator', role: 'employee' },
  { empNo: 'SAT0350', nameTh: 'นางสาวสุกัญญา ฟุงสูงเนิน', department: 'PC&L', division: 'PC&L', position: 'Operator', role: 'employee' },
  { empNo: 'SAT0364', nameTh: 'นางสาวพรทิพย์ พงษ์พิลา', department: 'QA/QC', division: 'QC', position: 'Operator', role: 'employee' },
  { empNo: 'SAT0380', nameTh: 'นายณรงค์ศักดิ์ ดวงไชยเงิน', department: 'Production', division: 'Spring', position: 'Operator', role: 'employee' },
  { empNo: 'SAT0390', nameTh: 'นายสันติภาพ โคตรแสง', department: 'Production', division: 'Factory Maintenance', position: 'Staff', role: 'employee' },
  { empNo: 'SAT0394', nameTh: 'นายโสภา อาริจิตร์ (Mr. Sopa Arijit)', department: 'PC&L', division: 'PC&L', position: 'Assistant Manager', role: 'dept_head', email: 'satpcl@suminoaapico.com' },
  { empNo: 'SAT0403', nameTh: 'นางสาวศศิวิมล ชูเชิดดอก (Miss Sasiwimol Chuchoeddok)', department: 'Accounting', division: 'Accounting/Finance', position: 'Officer', role: 'employee', email: 'sasiwimol.c@suminoaapico.com' },
  { empNo: 'SAT0406', nameTh: 'นางสาวจริยา ผิวพรรณ์ (Miss Jariya Phiwphan)', department: 'Administration', division: 'HR/GA', position: 'Officer (General Affairs/HR)', role: 'hr', email: 'jariya.p@suminoaapico.com' },
  { empNo: 'SAT0408', nameTh: 'นายคมศร คงโต', department: 'Production', division: 'Press', position: 'Operator', role: 'employee' },
  { empNo: 'SAT0413', nameTh: 'นางสาวพรพิมล ถมปัทม์ (Miss Pornpimol Thompat)', department: 'Production', division: 'Production Office', position: 'Staff', role: 'employee', email: 'sat_production@suminoaapico.com' },
  { empNo: 'SAT0416', nameTh: 'นางสาวพรพรรณ ชอบชื่น (Miss Pornpun Chopchoen)', department: 'Sales / Purchasing', division: 'Sales / Purchasing', position: 'Officer', role: 'employee', email: 'satsales@suminoaapico.com' },
  { empNo: 'SAT0417', nameTh: 'นายกิตติ์ธนา คำมูล (Mr. Kitthana Khoommoll)', department: 'Administration', division: 'HR/GA', position: 'IT Officer/HR/GA', role: 'admin', email: 'admin.it@suminoaapico.com' },
  { empNo: 'SAT0418', nameTh: 'นายสุทิวัส ทองแม้น (Mr. Suthiwat Thongmaen)', department: 'QA/QC', division: 'QA', position: 'Staff (CMM,Calibration)', role: 'employee', email: 'calibation@suminoaapico.com' },
  { empNo: 'SAT0433', nameTh: 'นางสาวธนัญญา สินดี (Miss Thananya Sindee)', department: 'Sales / Purchasing', division: 'Sales / Purchasing', position: 'Officer', role: 'employee', email: 'satpur@suminoaapico.com' },
  { empNo: 'SAT0435', nameTh: 'นางสาวขนิษฐา ฮวบลิ้ม', department: 'QA/QC', division: 'QC', position: 'Staff', role: 'employee' },
  { empNo: 'SAT0446', nameTh: 'นางสาวสุกานดา ปานเพชร', department: 'Production', division: 'Press', position: 'Operator', role: 'employee' },
  { empNo: 'SAT0448', nameTh: 'นางสาวปาริฉัตร สร้อยกุดเรือ (Miss Parichud Soikudrua)', department: 'PC&L', division: 'PC&L', position: 'Staff', role: 'employee', email: 'pcl2.sat@suminoaapico.com' },
  { empNo: 'SAT0451', nameTh: 'นายวัชระพล สีสันต์ (Mr. Watcharapon Seesun)', department: 'Administration', division: 'HR/GA', position: 'Interpreter Officer', role: 'employee', email: 'sat_interpreter@suminoaapico.com' },
  { empNo: 'SAT0452', nameTh: 'นางสาวณัฐกวีร์ เสาวรักษ์', department: 'Production', division: 'Precision Processing', position: 'Operator', role: 'employee' },
  { empNo: 'SAT0455', nameTh: 'นายวัชรพล คำมีรัตน์', department: 'Production', division: 'Assembly', position: 'Operator', role: 'employee' },
  { empNo: 'SAT0456', nameTh: 'นายธีระพงษ์ พรมทิพย์', department: 'Production', division: 'Precision Processing', position: 'Operator', role: 'employee' },
  { empNo: 'SAT0458', nameTh: 'นางสาวธนาภรณ์ แก้วหาญ (Miss Thanaporn Kaewhan)', department: 'Administration', division: 'HR/GA', position: 'Safety Officer', role: 'employee', email: 'thanaporn.k@suminoaapico.com' },
  { empNo: 'SAT0465', nameTh: 'นายวิศรุต ไชยสิทธิ์', department: 'Administration', division: 'HR/GA', position: 'Driver', role: 'employee' },
  { empNo: 'SAT0470', nameTh: 'นายธงชัย ถมปัทม์', department: 'Production', division: 'Press', position: 'Operator', role: 'employee' },
  { empNo: 'SAT0471', nameTh: 'นางสาวอารีรัตน์ ทองแม้น', department: 'Production', division: 'Spring', position: 'Operator', role: 'employee' },
  { empNo: 'SAT0481', nameTh: 'นางสาวสุนิษา ช่างขาว', department: 'Production', division: 'Spring', position: 'Operator', role: 'employee' },
  { empNo: 'SAT0486', nameTh: 'นางสาวสุดารัตน์ บัวไข', department: 'Production', division: 'Assembly', position: 'Operator', role: 'employee' },
  { empNo: 'SAT0488', nameTh: 'นางสาววารุณี วงษ์อ่อน', department: 'Production', division: 'Press', position: 'Operator', role: 'employee' },
  { empNo: 'SAT0490', nameTh: 'นายรณกร จันทรเนตรสกุล (Mr. Ronnakorn Chantaranetsakul)', department: 'Sales / Purchasing / PE', division: 'Production Engineering', position: 'Engineer', role: 'employee', email: 'pe@suminoaapico.com' },
  { empNo: 'SAT0492', nameTh: 'Mr. Takanori Nakazawa (ทาคาโนริ นากาซาวะ)', department: 'Management', division: 'Management', position: 'Plant Manager', role: 'manager', email: 'nakazawa.t@suminoaapico.com' },
  { empNo: 'SAT0499', nameTh: 'นางสาวอารยา ดีประเสริฐ', department: 'Production', division: 'Spring', position: 'Operator', role: 'employee' },
  { empNo: 'SAT0500', nameTh: 'นางสาวภัทรปภา โยมา', department: 'Production', division: 'Spring', position: 'Operator', role: 'employee' },
  { empNo: 'SAT0502', nameTh: 'นางสาวธีราพร เกิดโท้ (Miss Theeraphorn Kertoe)', department: 'PC&L', division: 'PC&L', position: 'Senior Officer', role: 'employee', email: 'satpcl@suminoaapico.com' },
  { empNo: 'SAT0505', nameTh: 'นางสาวลลนา กุลวงศ์ (Miss Lalana Kulawong)', department: 'Accounting', division: 'Accounting/Finance', position: 'Officer', role: 'employee', email: 'lalana.k@suminoaapico.com' },
  { empNo: 'SAT0512', nameTh: 'นางสาวอุบลวรรณ มีแสง', department: 'Production', division: 'Spring', position: 'Operator', role: 'employee' },
  { empNo: 'SAT0513', nameTh: 'นางสาวพรกมล กลางสุวรรณ (Miss Phornkamol Chumchan)', department: 'Production', division: 'Production Office', position: 'Staff', role: 'employee', email: 'sat_production@suminoaapico.com' },
  { empNo: 'SAT0523', nameTh: 'นางสาวปฎิพร พัฒนโพธิ์', department: 'QA/QC', division: 'QC', position: 'Operator', role: 'employee' },
  { empNo: 'SAT0543', nameTh: 'นายรัชภาคย์ ขยันการ', department: 'QA/QC', division: 'QC', position: 'Operator', role: 'employee' },
  { empNo: 'SAT0546', nameTh: 'นางสาวมิ่งกมล วิทยาเวทย์', department: 'QA/QC', division: 'QC', position: 'Operator', role: 'employee' },
  { empNo: 'SAT0554', nameTh: 'นางสาวจิรนันท์ ทิพวัน', department: 'Production', division: 'Press', position: 'Operator', role: 'employee' },
  { empNo: 'SAT0558', nameTh: 'นางสาวบุษดี สารโภคา', department: 'QA/QC', division: 'QC', position: 'Operator', role: 'employee' },
  { empNo: 'SAT0562', nameTh: 'นายศิรวัชน์ ไกรเพชร', department: 'Production', division: 'Die Maintenance', position: 'Staff', role: 'employee' },
  { empNo: 'SAT0566', nameTh: 'นายประยูร สุทธเขต', department: 'PC&L', division: 'PC&L', position: 'Staff', role: 'employee' },
  { empNo: 'SAT0575', nameTh: 'นายวีระ กลิ่นสีสุข', department: 'Production', division: 'Press', position: 'Operator', role: 'employee' },
  { empNo: 'SAT0576', nameTh: 'นายเมธี ทองไทยสง', department: 'Production', division: 'Assembly', position: 'Operator', role: 'employee' },
  { empNo: 'SAT0591', nameTh: 'นายอิฐอรัญ รินทอง', department: 'Production', division: 'Precision Processing', position: 'Operator', role: 'employee' },
  { empNo: 'SAT0595', nameTh: 'นางสาวธีราพร เกิดโท้ (Miss Theeraphorn Kertoe)', department: 'PC&L', division: 'PC&L', position: 'Senior Officer', role: 'employee', email: 'satpcl@suminoaapico.com' },
  { empNo: 'SAT0598', nameTh: 'นางสาววิไลพร กิติผง', department: 'QA/QC', division: 'QC', position: 'Operator', role: 'employee' },
  { empNo: 'SAT0603', nameTh: 'นายธนิต เสียงเพราะ', department: 'Production', division: 'Press', position: 'Operator', role: 'employee' },
  { empNo: 'SAT0608', nameTh: 'นายลิว ดอง (Mr. Liu Dong)', department: 'Management', division: 'Management', position: 'Managing Director', role: 'manager', email: 'liutom66@suminoaapico.com' },
  { empNo: 'SAT0615', nameTh: 'นายโยชิยูคิ โคนิชิ (Mr. Yoshiyuki Konishi)', department: 'Management', division: 'Management', position: 'Plant Manager', role: 'manager', email: 'konishi.y@suminoaapico.com' },
  { empNo: 'SAT0618', nameTh: 'นายจีรพงษ์ ชัยเต็ม (Mr. Jeerapong Chaitem)', department: 'Production', division: 'Production Office', position: 'Engineer', role: 'employee', email: 'sat_production2@suminoaapico.com' },
  { empNo: 'SAT0619', nameTh: 'นายโทชิฮิโกะ ยามาโมโต', department: 'Management', division: 'Management', position: 'Mechanical Technician (Wire Spring)', role: 'employee' },
  { empNo: 'SAT0620', nameTh: 'นายไดสุเกะ ทาคาคุระ', department: 'Management', division: 'Management', position: 'Mechanical Technician (Plate Spring)', role: 'employee' },
  { empNo: 'SAT0627', nameTh: 'นายวัชระพล สีสันต์ (Mr. Watcharapon Seesun)', department: 'Administration', division: 'HR/GA', position: 'Interpreter Officer', role: 'employee', email: 'sat_interpreter@suminoaapico.com' },
  { empNo: 'SAT0628', nameTh: 'นางสาวนริศรา พาณิชย์สิริไพบูลย์', department: 'PC&L', division: 'PC&L', position: 'Staff', role: 'employee' },
  { empNo: 'SAT0631', nameTh: 'นางสาวชุติมา เพียชิน', department: 'QA/QC', division: 'QC', position: 'Operator (Sub SAT)', role: 'employee' },
  { empNo: 'SAT0632', nameTh: 'นายอุทิศ สีสุชาติ', department: 'Production', division: 'Spring', position: 'Technician', role: 'employee' },
];

function escapeSql(val: string): string {
  return val.replace(/'/g, "''");
}

export function generateEmployeesSqlScript(
  records: Array<{
    empNo: string;
    nameTh: string;
    department: string;
    division: string;
    position: string;
    role: string;
    email?: string | null;
  }> = CORPORATE_EMPLOYEES
): string {
  const header = `-- ============================================================================
-- SUMINO AAPICO (Thailand) Co.,Ltd. - DocFlow TH Database SQL Script
-- ตารางข้อมูลระบบจัดการคำร้องและอนุมัติเอกสาร (รองรับทั้ง SQL Import และ Firebase)
-- ============================================================================

CREATE TABLE IF NOT EXISTS employees (
    id SERIAL PRIMARY KEY,
    emp_no VARCHAR(32) UNIQUE NOT NULL,
    name_th VARCHAR(200) NOT NULL,
    department VARCHAR(120),
    division VARCHAR(120),
    position VARCHAR(120),
    role VARCHAR(50) DEFAULT 'employee',
    email VARCHAR(200),
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE IF NOT EXISTS users (
    uid VARCHAR(128) PRIMARY KEY,
    name VARCHAR(200) NOT NULL,
    email VARCHAR(200),
    employee_code VARCHAR(32),
    position VARCHAR(120),
    department VARCHAR(120),
    role VARCHAR(50) DEFAULT 'employee',
    signature_url TEXT,
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE IF NOT EXISTS document_requests (
    id VARCHAR(128) PRIMARY KEY,
    doc_number VARCHAR(40) UNIQUE NOT NULL,
    form_type VARCHAR(32) NOT NULL,
    requester_uid VARCHAR(128) NOT NULL,
    requester_employee_code VARCHAR(32),
    requester_name VARCHAR(200) NOT NULL,
    requester_email VARCHAR(200),
    requester_department VARCHAR(120) NOT NULL,
    form_data JSONB NOT NULL,
    delivery_method VARCHAR(32) DEFAULT 'pdf',
    status VARCHAR(40) DEFAULT 'pending_dept_head',
    requester_signature_url TEXT,
    dept_head_uid VARCHAR(128),
    dept_head_name VARCHAR(200),
    dept_head_signature_url TEXT,
    dept_head_approved_at TIMESTAMP,
    hr_uid VARCHAR(128),
    hr_name VARCHAR(200),
    hr_signature_url TEXT,
    hr_approved_at TIMESTAMP,
    manager_uid VARCHAR(128),
    manager_name VARCHAR(200),
    manager_signature_url TEXT,
    manager_approved_at TIMESTAMP,
    receipt_signature_url TEXT,
    received_at TIMESTAMP,
    rejected_by VARCHAR(200),
    rejected_reason TEXT,
    rejected_at TIMESTAMP,
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE IF NOT EXISTS approval_logs (
    id VARCHAR(128) PRIMARY KEY,
    request_id VARCHAR(128) NOT NULL REFERENCES document_requests(id) ON DELETE CASCADE,
    actor_uid VARCHAR(128) NOT NULL,
    actor_name VARCHAR(200) NOT NULL,
    actor_role VARCHAR(40) NOT NULL,
    action VARCHAR(40) NOT NULL,
    comment TEXT,
    signature_url TEXT,
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE IF NOT EXISTS email_notifications (
    id VARCHAR(128) PRIMARY KEY,
    request_id VARCHAR(128) NOT NULL REFERENCES document_requests(id) ON DELETE CASCADE,
    doc_number VARCHAR(40),
    requester_uid VARCHAR(128),
    requester_department VARCHAR(120),
    recipient_email VARCHAR(200),
    recipient_name VARCHAR(200),
    action_url VARCHAR(300),
    stage VARCHAR(40),
    subject VARCHAR(300) NOT NULL,
    body TEXT NOT NULL,
    status VARCHAR(32) DEFAULT 'sent',
    sent_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
);

-- ข้อมูลพนักงานทั้งหมด ${records.length} รายการ
INSERT INTO employees (emp_no, name_th, department, division, position, role, email) VALUES
`;

  const valuesLines = records.map(
    (r) =>
      `('${escapeSql(r.empNo.trim())}', '${escapeSql(r.nameTh.trim())}', '${escapeSql(r.department.trim())}', '${escapeSql(r.division.trim())}', '${escapeSql(r.position.trim())}', '${escapeSql(r.role.trim())}', ${r.email ? `'${escapeSql(r.email.trim())}'` : 'NULL'})`
  );

  return (
    header +
    valuesLines.join(',\n') +
    `\nON CONFLICT (emp_no) DO UPDATE SET\n` +
    `    name_th = EXCLUDED.name_th,\n` +
    `    department = EXCLUDED.department,\n` +
    `    division = EXCLUDED.division,\n` +
    `    position = EXCLUDED.position,\n` +
    `    role = EXCLUDED.role,\n` +
    `    email = COALESCE(EXCLUDED.email, employees.email);\n`
  );
}
