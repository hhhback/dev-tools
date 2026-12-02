import kr.dogfoot.hwplib.object.HWPFile;
import kr.dogfoot.hwplib.object.bodytext.Section;
import kr.dogfoot.hwplib.object.bodytext.paragraph.*;
import kr.dogfoot.hwplib.object.bodytext.control.*;
import kr.dogfoot.hwplib.object.bodytext.control.table.*;
import kr.dogfoot.hwplib.reader.HWPReader;
public class DumpCellProp {
    static int ti = 0;
    public static void main(String[] a) throws Exception {
        HWPFile hwp = HWPReader.fromFile(a[0]);
        for (Section s : hwp.getBodyText().getSectionList())
            for (Paragraph p : s.getParagraphs()) scan(p);
    }
    static void scan(Paragraph p) throws Exception {
        if (p.getControlList() == null) return;
        for (Control c : p.getControlList()) {
            if (!(c instanceof ControlTable)) continue;
            ControlTable t = (ControlTable) c; ti++;
            int r = 0;
            for (Row row : t.getRowList()) {
                int ci = 0;
                for (Cell cell : row.getCellList()) {
                    var pr = cell.getListHeader().getProperty();
                    String first = "";
                    for (Paragraph cp : cell.getParagraphList().getParagraphs())
                        if (cp.getText() != null && !cp.getText().getNormalString(0).trim().isEmpty()) {
                            first = cp.getText().getNormalString(0).trim(); break; }
                    System.out.printf("표%-2d r%dc%d 줄바꿈=%-28s 세로정렬=%-8s 폭=%-6d :: %s%n",
                        ti, r, ci, pr.getLineChange(), pr.getTextVerticalAlignment(),
                        cell.getListHeader().getTextWidth(),
                        first.length() > 28 ? first.substring(0, 28) : first);
                    ci++;
                }
                r++;
            }
        }
    }
}
