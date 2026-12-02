import kr.dogfoot.hwplib.object.HWPFile;
import kr.dogfoot.hwplib.object.bodytext.Section;
import kr.dogfoot.hwplib.object.bodytext.paragraph.*;
import kr.dogfoot.hwplib.reader.HWPReader;
public class DumpCC {
    public static void main(String[] a) throws Exception {
        HWPFile hwp = HWPReader.fromFile(a[0]);
        Section s = hwp.getBodyText().getSectionList().get(0);
        int lo = Integer.parseInt(a[1]), hi = Integer.parseInt(a[2]);
        for (int i = lo; i <= hi && i < s.getParagraphCount(); i++) {
            Paragraph p = s.getParagraph(i);
            String t = p.getText()==null ? "<null>" : p.getText().getNormalString(0).replaceAll("\\s+"," ");
            System.out.printf("p%03d charCount=%-4d charList=%-4d ls=%-2d :: %s%n",
                i, p.getHeader().getCharacterCount(),
                p.getText()==null?-1:p.getText().getCharList().size(),
                p.getLineSeg()==null?0:p.getLineSeg().getLineSegItemList().size(),
                t.length()>34 ? t.substring(0,34) : t);
        }
    }
}
